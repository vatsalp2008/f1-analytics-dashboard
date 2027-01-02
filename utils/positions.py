"""Where every car was, all race long: OpenF1's position feed, repaired with the official lap times.

OpenF1 reports each car's x, y, z about four times a second, but it snaps every
car to one of two roads: a line round the track, or the pit lane. So a position
is really one number, how many laps the car has driven, plus which road it is
on. Working in laps keeps the corners exact, however much of the feed's timing
jitter is smoothed away.

The feed also fails in every way a feed can: it runs late, skips, freezes,
loses cars and sometimes stops for good. `build` checks it against the lap and
sector times, throws out what can't be true, and drives the cars through what's
left at the rhythm of a real lap.

Times are seconds from lights out, distances metres, progress laps.
"""
from __future__ import annotations

from bisect import bisect_left
from collections import defaultdict
from dataclasses import dataclass, field, replace
from datetime import datetime
from functools import cache

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.linalg import solveh_banded
from scipy.ndimage import maximum_filter1d
from scipy.signal import savgol_filter
from scipy.spatial import cKDTree

FINE_HZ = 8            # working rate
JITTER = 11            # Savitzky-Golay window at FINE_HZ while checking the feed (1.4 s, cubic)
STIFF = 43.0           # how strongly the finished positions resist changes of speed: anything quicker than half a second is jitter
PULL, BRAKE = 15.0, 55.0  # m/s², the most a car can speed up and slow down
SOURCE_UNIT = 0.1      # OpenF1 positions are in tenths of a metre
TRACK_STEP = 6.0       # metres between points on a road
ON_ROAD = 1.5          # metres: the feed puts cars within centimetres of a road, so anything this close is on it
HOP = 4                # samples in which the feed moves a car across from the track to the pit lane
OFF_ROAD = 60.0        # metres from both roads: the feed has lost the car
SLOT = 8.0             # metres between grid slots
HOLE = 1.6             # seconds without a sample before a stretch counts as missing (the feed's normal worst case is 1.4)
EDGE = 0.6             # seconds either side of a hole that smoothing blurs into it
MAX_GAP = 10.0         # longer stretches without a single reading are reported, not hidden
FROZEN = 15.0          # metres: a car that "stood still" and then turns up this far away was driving; the feed had frozen
TOP_SPEED = 105.0      # m/s (378 km/h): anything much faster means the feed skipped
CARRIED = 18.0         # m/s (65 km/h): what a recovery truck stays under, and a car that drives on doesn't
COLLECTED = 60.0       # seconds a broken-down car stands before one takes it away
LATE = 1.5             # seconds behind the timing lines, across the field, before the feed is distrusted
SCRAMBLED = 5.0        # seconds ahead of them, which can't be: the samples are out of order (2026 Hungary, minutes 9 to 20)
ASTRAY = 8.0           # seconds one car's position and its own lap times may disagree
FASTEST = 1.2          # times the pace of the best lap: nobody drives any stretch quicker than this
APART = 1.5            # seconds: known moments closer together than this say more about jitter than about speed
LAUNCH = ((0.0, 0.0), (1.5, 5.5), (3.0, 33.0), (4.5, 87.0), (6.0, 167.0))  # metres covered since lights out: the median of 650 real starts
GETAWAY = 1.8          # seconds until a car has covered 10 m: the same within 0.2 s at nearly every race


def seconds(iso: str, t0: datetime) -> float:
    return (datetime.fromisoformat(iso) - t0).total_seconds()


def around_zero(share):
    """Lap shares near the timing line as small signed numbers: 0.98 becomes -0.02."""
    return (share + 0.5) % 1 - 0.5


def stretches(mask: np.ndarray) -> list[tuple[int, int]]:
    """[start, end) index ranges where mask is True."""
    edges = np.flatnonzero(np.diff(np.concatenate([[0], np.asarray(mask).astype(int), [0]])))
    return [(int(a), int(b)) for a, b in zip(edges[::2], edges[1::2])]


# ─── reading the feed ─────────────────────────────────────────────────────────

def clean_samples(rows: list[dict], t0: datetime) -> np.ndarray:
    """[n, 4] array of t (s), x, y, z (m), time-ordered. (0, 0) means "no position" in the feed."""
    a = np.array([[seconds(r["date"], t0), r["x"], r["y"], r["z"]] for r in rows
                  if r.get("x") is not None and (r["x"] or r["y"])], dtype=float).reshape(-1, 4)
    a[:, 1:] *= SOURCE_UNIT
    _, first = np.unique(a[:, 0], return_index=True)
    return a[first]


def thaw(samples: np.ndarray) -> np.ndarray:
    """Drop repeats of a position the feed was stuck on while the car drove on, keeping the first.

    A car that really stands still carries on from where it stood. When the
    GPS fails, OpenF1 only updates as a car passes one of ~25 fixed points
    round the lap (2026 Hungary, after 20 minutes): exact moments, with the
    old position repeated in between.
    """
    if len(samples) < 3:
        return samples
    fresh = np.flatnonzero(np.concatenate([[True], (np.diff(samples[:, 1:3], axis=0) != 0).any(axis=1)]))
    held = np.diff(samples[fresh, 0])
    moved = np.hypot(*np.diff(samples[fresh, 1:3], axis=0).T)
    keep = np.ones(len(samples), dtype=bool)
    for i in np.flatnonzero((held > HOLE) & (moved > FROZEN)):
        keep[fresh[i] + 1:fresh[i + 1]] = False
    return samples[keep]


def known(sampled: np.ndarray, times: np.ndarray) -> np.ndarray:
    """For each time, whether the feed really says where the car was (rather than a long interpolation).

    Leaves out the edges of holes, which smoothing blurs, and scraps too short to trust.
    """
    if len(sampled) < 2:
        return np.zeros(len(times), dtype=bool)
    i = np.clip(np.searchsorted(sampled, times), 1, len(sampled) - 1)
    inside = (times >= sampled[0] - HOLE) & (times <= sampled[-1] + HOLE)
    seen = inside & ((sampled[i] - sampled[i - 1] <= HOLE) | (times < sampled[0]) | (times > sampled[-1]))
    edge = int(round(EDGE / (times[1] - times[0])))
    for a, b in stretches(seen):
        lo, hi = a + edge if a else 0, b - edge if b < len(times) else b
        seen[a:lo] = seen[max(lo, hi):b] = False
        if (hi - lo) * (times[1] - times[0]) < APART:
            seen[a:b] = False
    return seen


def early_by(samples: dict[int, np.ndarray]) -> float:
    """Seconds by which cars leave the grid before the lap times say the race began, 0 for a normal race.

    Positions can only run late, so an early getaway means the timing clock
    itself is slow, all race long (2026 Austria, by 1.8 s).
    """
    left = []
    for a in samples.values():
        waiting = a[(a[:, 0] > -9) & (a[:, 0] < -4)]
        later = a[a[:, 0] >= -4]
        if len(waiting) < 5 or np.ptp(waiting[:, 1:3], axis=0).max() > 2:
            continue
        gone = np.hypot(*(later[:, 1:3] - np.median(waiting[:, 1:3], axis=0)).T)
        k = int(np.argmax(gone > 10))
        if k and gone[k] < 60:  # further in one step means the feed only just found the car
            left.append(float(np.interp(10, gone[k - 1:k + 1], later[k - 1:k + 1, 0])))
    late = float(np.median(left)) - GETAWAY if len(left) >= 8 else 0.0
    return round(-late, 2) if late < -0.5 else 0.0  # as it is stored, so a replay's details can be rebuilt exactly


# ─── the track and the pit lane ───────────────────────────────────────────────

class Road:
    """Evenly spaced points along a road: the loop of the track, or the pit lane from one end to the other."""

    def __init__(self, points: np.ndarray, loop: bool = True):
        self.points, self.loop = points, loop
        self.pieces = len(points) if loop else len(points) - 1
        self.length = float(np.hypot(*(np.roll(points, -1, axis=0) - points)[:self.pieces, :2].T).sum())
        self.nearest = cKDTree(points[:, :2])

    @classmethod
    def through(cls, points: np.ndarray, loop: bool = True, step: float = TRACK_STEP) -> "Road":
        """A road through these points in order, however far apart they are, starting from the first."""
        path = np.vstack([points, points[:1]]) if loop else points
        so_far = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(path[:, :2], axis=0).T))])
        n = int(round(so_far[-1] / step))
        curve = CubicSpline(so_far, path, bc_type="periodic" if loop else "not-a-knot")
        return cls(curve(np.arange(n if loop else n + 1) / n * so_far[-1]), loop)

    def at(self, share: np.ndarray) -> np.ndarray:
        """[n, 3] points `share` of the way along. On a loop 1.25 is the same place as 0.25."""
        share = np.asarray(share, dtype=float)
        f = (share % 1 if self.loop else np.clip(share, 0, 1)) * self.pieces
        i = np.minimum(np.floor(f).astype(int), self.pieces - 1)
        u = (f - i)[:, None]
        return self.points[i] * (1 - u) + self.points[(i + 1) % len(self.points)] * u

    def measure(self, piece: np.ndarray, xy: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """(share of the way along, metres away) of each position, measured from the given pieces of the road."""
        piece = piece % self.pieces if self.loop else np.clip(piece, 0, self.pieces - 1)
        start = self.points[piece, :2]
        way, off = self.points[(piece + 1) % len(self.points), :2] - start, xy - start
        u = np.clip((off * way).sum(axis=1) / np.maximum((way ** 2).sum(axis=1), 1e-9), 0, 1)
        return (piece + u) / self.pieces, np.hypot(*(off - way * u[:, None]).T)

    def find(self, xy: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """(share of the way along, metres away) of each position, measured from the nearest point of the road."""
        xy = np.asarray(xy, dtype=float)[:, :2]
        i = self.nearest.query(xy)[1]
        (share, away), (other, further) = self.measure(i - 1, xy), self.measure(i, xy)
        return np.where(further < away, other, share), np.minimum(away, further)


@dataclass
class Lane:
    """The pit lane, and the places on the track it runs between, as shares of a lap (negative before the timing line).

    Progress runs evenly along it, so a car's laps keep counting up smoothly
    on the way through, even where the lane cuts a corner (Silverstone) or lies
    beside a straight that heads the other way (Monaco).
    """
    road: Road
    start: float
    end: float
    timed: list[float] = field(default_factory=list)  # where stops are timed from and to: the lines marking the speed limit

    def reach(self, laps: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """(the lap that ends beside this stretch of pit lane, how far along the lane it is) for progress in laps.

        Outside 0 to 1 the car isn't alongside it.
        """
        laps = np.asarray(laps, dtype=float)
        lap = np.round(laps - (self.start + self.end) / 2)
        return lap.astype(int), (laps - lap - self.start) / (self.end - self.start)

    def beside(self, track: Road) -> "Lane":
        """The same pit lane with its ends found on another season's tracing of the track, which can be a little longer."""
        start, end = around_zero(track.find(self.road.points[[0, -1]])[0]).tolist()
        end += end < start
        return Lane(self.road, start, end, [start + (x - self.start) / (self.end - self.start) * (end - start) for x in self.timed])


def follow(track: Road, lane: Lane | None, samples: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(laps, whether in the pit lane, metres off the road) at each sample, with laps counting on from the first."""
    xy = samples[:, 1:3]
    share, away = track.find(xy)
    in_lane = np.zeros(len(xy), dtype=bool)
    if lane:
        part, aside = lane.road.find(xy)
        in_lane = aside < away
        for a, b in stretches((away < ON_ROAD) & (aside < ON_ROAD)):  # where the roads meet, or cross (Abu Dhabi's tunnel)
            in_lane[a:b] = (a > 0 and in_lane[a - 1]) or (b < len(xy) and in_lane[b])
        share = np.where(in_lane, (lane.start + part * (lane.end - lane.start)) % 1, share)
        away = np.where(in_lane, aside, away)
    reach = TOP_SPEED * np.diff(samples[:, 0]) + 60
    for i in np.flatnonzero(np.abs(around_zero(np.diff(share))) * track.length > reach) + 1:
        if in_lane[i] or abs(around_zero(share[i] - share[i - 1])) * track.length <= reach[i - 1]:
            continue  # it was the sample before that was wrong, and it has been put right
        # Where the track comes close to itself (the bridge at Suzuka) the nearest point can be on the wrong piece of road.
        most = int(reach[i - 1] / track.length * track.pieces) + 1
        near = int(share[i - 1] * track.pieces) + np.arange(-most, most + 1)
        shares, distances = track.measure(near, np.repeat(xy[i:i + 1], len(near), axis=0))
        k = distances.argmin()
        if distances[k] < away[i] + 5:
            share[i], away[i] = shares[k], distances[k]
    return np.unwrap(share, period=1), in_lane, away


def rough_track(lap_paths: list[np.ndarray], step: float = TRACK_STEP) -> Road:
    """The loop of the circuit: the median of several laps, evenly spaced from the timing line."""
    def by_distance(p: np.ndarray) -> tuple[np.ndarray, float]:
        loop = np.vstack([p, p[:1]])
        d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(loop[:, :2], axis=0).T))])
        return np.stack([loop[:, 0], loop[:, 1], loop[:, 2], d / d[-1]], axis=1), d[-1]

    measured = [by_distance(p) for p in lap_paths]
    n = int(round(np.median([length for _, length in measured]) / step))
    at = np.arange(n) / n
    return Road(np.median([np.stack([np.interp(at, m[:, 3], m[:, k]) for k in range(3)], axis=1) for m, _ in measured], axis=0))


def refine(road: Road, points: np.ndarray, step: float = TRACK_STEP) -> Road:
    """The road the feed snaps cars to, to within centimetres, from every sample near a rough version of it.

    Each point of the road becomes a straight-line fit through the samples
    around it. Laps smoothed over time cut corners; the samples themselves don't.
    """
    for near in (12.0, 3.0, 1.0):
        share, away = road.find(points)
        n = int(round(road.length / step))
        size = n if road.loop else n + 1
        use = (away < near) & (road.loop | ((share > 0) & (share < 1)))
        at = share[use] * n
        spot = np.round(at).astype(int)
        d, spot = at - spot, spot % size
        total = lambda w: np.bincount(spot, w, minlength=size)  # noqa: E731
        count, s1, s2 = total(None), total(d), total(d * d)
        spread_out = count * s2 - s1 ** 2
        ok = (count >= 6) & (spread_out > 0.01 * count ** 2)
        fitted = road.at(np.arange(size) / n)
        for k in range(3):
            p = points[use, k]
            fitted[ok, k] = ((s2 * total(p) - s1 * total(d * p)) / np.where(ok, spread_out, 1))[ok]
        road = Road.through(fitted, road.loop, step)
    pad, z = 8, road.points[:, 2]
    road.points[:, 2] = savgol_filter(np.concatenate([z[-pad:], z, z[:pad]]) if road.loop else np.pad(z, pad, mode="edge"), 15, 2)[pad:-pad]
    return road


def pit_lane(track: Road, visits: list[np.ndarray]) -> Lane | None:
    """The pit lane, from the samples of cars that went through it, each from well before to well after.

    In the feed it has a line of its own, several metres from the track's even
    where the two meet, and cars hop across from one sample to the next. Here a
    ramp at each end joins them up.
    """
    paths, ends = [], []
    for a in visits:
        moved = np.hypot(*np.diff(a[:, 1:3], axis=0).T) > 0.5 if len(a) > 1 else []
        p = np.vstack([a[:1, 1:], a[1:][moved, 1:]])  # standing in the box adds nothing
        share, away = track.find(p)
        on = away < ON_ROAD
        # Back on the track means three samples in a row: Abu Dhabi's pit exit passes under it.
        settled = on & np.concatenate([[False], on[:-1]]) & np.concatenate([on[1:], [False]])
        i, j = max(stretches(~settled), key=lambda ab: ab[1] - ab[0], default=(0, 0))
        path = p[i + HOP:j - HOP]
        if i > 0 and j < len(p) and len(path) > 10 and np.hypot(*np.diff(path[:, :2], axis=0).T).max() < 60:  # seen all the way
            paths.append(path)
            ends.append(around_zero(share[[i, j - 1]]))
    if len(paths) < 3:
        return None
    usual = np.abs(np.array(ends) - np.median(ends, axis=0)).max(axis=1) * track.length

    def oddness(k: int) -> float:
        """How far a visit strays from all the others, at most, plus how unusual the places are where it left and joined the track."""
        rest = np.concatenate([p[:, :2] for i, p in enumerate(paths) if i != k])
        return float(cKDTree(rest).query(paths[k][:, :2])[0].max()) + max(0.0, usual[k] - 20)

    typical = min(range(len(paths)), key=oddness)  # the most typical visit gives the shape, then all of them the detail
    spine = paths[typical][:2]
    for p in paths[typical][2:]:
        if (p - spine[-1])[:2] @ (spine[-1] - spine[-2])[:2] > 0 and np.hypot(*(p - spine[-1])[:2]) > 4:  # onwards: cars get pushed back into their box
            spine = np.vstack([spine, p])
    lane = refine(Road.through(spine, loop=False), np.concatenate(paths)).points
    start, entry, lane = ramp(track, lane, ends[typical][0], 1)
    end, way_out, lane = ramp(track, lane[::-1], ends[typical][1], -1)
    return Lane(Road.through(np.vstack([entry, lane[::-1], way_out[::-1]]), loop=False), start, end + (end < start))


def ramp(track: Road, lane: np.ndarray, near: float, way: int) -> tuple[float, np.ndarray, np.ndarray]:
    """(where on the track it begins, the points of a ramp from there to the lane, what is left of the lane).

    Of the curves that begin near the place where cars cross over, this takes
    the gentlest. `way` is 1 where the lane begins and -1 where it ends, with
    the lane given back to front.
    """
    best = (np.inf,)
    for back in range(0, 130, 10):  # metres before the crossing
        for skip in range(0, min(12, len(lane) - 2), 2):  # points into the lane
            place = near - way * back / track.length
            a, ahead = track.at([place, place + 5 / track.length])
            b, onwards = lane[skip], lane[skip + 1] - lane[skip]
            size = np.hypot(*(b - a)[:2])
            leave, arrive = (v / np.hypot(*v[:2]) * size for v in (way * (ahead - a), onwards))
            t = np.linspace(0, 1, max(3, int(size / TRACK_STEP) + 1))[:, None]
            curve = (2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * leave + (3 * t ** 2 - 2 * t ** 3) * b + (t ** 3 - t ** 2) * arrive
            heading = np.unwrap(np.arctan2(*np.vstack([leave, np.diff(curve, axis=0), arrive])[:, 1::-1].T))
            cost = np.degrees(np.abs(np.diff(heading)).max()) + 0.15 * (back + skip * TRACK_STEP)
            if cost < best[0]:
                best = (cost, float(place), curve[:-1], lane[skip:])
    return best[1:]


def clean_laps(laps: list[dict], complete, per_driver: int = 3, limit: int = 30) -> list[dict]:
    """Green-flag laps close to the fastest pace, spread across drivers, to trace the track from.

    `complete(lap)` says whether the car's positions are good for the whole lap.
    """
    timed = [l for l in laps if l.get("lap_duration") and l.get("date_start") and l["lap_number"] >= 2 and not l.get("is_pit_out_lap") and complete(l)]
    if not timed:
        return []
    best = min(l["lap_duration"] for l in timed)
    picked, count = [], {}
    for l in sorted(timed, key=lambda l: l["lap_duration"]):
        n = l["driver_number"]
        if l["lap_duration"] > best * 1.07 or len(picked) >= limit:
            break
        if count.get(n, 0) < per_driver:
            count[n] = count.get(n, 0) + 1
            picked.append(l)
    return picked


def rhythm(laps: list[np.ndarray], points: int = 200) -> np.ndarray:
    """Share of the lap covered at each 1/points of the lap time, on a typical fast lap (each given as progress over time).

    Lets a missing stretch be driven like a real one: quick on the straights, slow in the hairpins.
    """
    shares = [np.interp(np.linspace(0, 1, points + 1), np.linspace(0, 1, len(x)), (x - x[0]) / (x[-1] - x[0])) for x in laps if 0.9 < x[-1] - x[0] < 1.1]
    profile = np.maximum.accumulate(np.median(shares, axis=0))
    profile[0], profile[-1] = 0.0, 1.0
    return profile


# ─── the lap clock ────────────────────────────────────────────────────────────

def settle_lap_starts(starts: list[float], lengths: list[float | None], reach: int = 3) -> list[float]:
    """Lap start times, corrected with the measured lap times.

    OpenF1 dates a lap by when the timing message arrived: usually within
    0.2 s, now and then many seconds late. Lap times are measured at the line
    itself, so each start is moved to where the starts around it, plus the
    laps in between, agree it was. `starts` has one entry more than `lengths`
    (the end of the last lap). NaN starts next to a timed lap are filled in.
    """
    t = np.array(starts, dtype=float)
    timed = [bool(length) for length in lengths]
    run = np.concatenate([[0], np.cumsum([length or 0 for length in lengths])])
    chain = np.concatenate([[0], np.cumsum([not ok for ok in timed])])  # a lap without a time breaks the chain
    offset = t - run
    for k in range(len(t)):
        near = sorted(offset[j] for j in range(max(0, k - reach), min(len(t), k + reach + 1)) if chain[j] == chain[k] and not np.isnan(offset[j]))
        if near:
            t[k] = run[k] + near[(len(near) - 1) // 2]  # messages come late, not early: with two, believe the earlier
    return t.tolist()


def strain(starts: list[float], t: np.ndarray, progress: np.ndarray, lap_time: float) -> np.ndarray:
    """Seconds of impossible driving it would take to have done `progress` laps at time `t`, given when each lap began.

    Impossible means backwards, or more than FASTEST times the pace of the best lap (`lap_time` seconds).
    """
    clock = np.append(starts, np.inf)
    lap = np.clip(np.searchsorted(clock, t, "right") - 1, 0, len(starts) - 1)
    since, until = np.maximum(t - clock[lap], 0), clock[lap + 1] - t
    out, left = (progress - lap) * lap_time, (lap + 1 - progress) * lap_time
    return np.maximum(np.maximum(-out, out - FASTEST * since), 0) + np.maximum(np.maximum(-left, left - FASTEST * until), 0)


def laps_driven(starts: list[float], t: np.ndarray, share: np.ndarray, lap_time: float) -> np.ndarray:
    """Progress in laps of a car seen `share` of the way round at time `t`, counting laps with the lap clock.

    Near the line the clock and the position can disagree about which side of
    it the car is on, most of all in a slow pit lane, so of the laps it could
    be this takes the one with the least strain. A grid slot behind the line
    counts as just under zero laps.
    """
    t, share = np.atleast_1d(np.asarray(t, dtype=float)), np.atleast_1d(np.asarray(share, dtype=float))
    lap = np.clip(np.searchsorted(starts, t, "right") - 1, 0, None)
    options = lap + share + np.array([[0], [-1], [1]])  # the clock's own lap first, so it wins a tie
    return options[strain(starts, t, options, lap_time).argmin(axis=0), np.arange(len(t))]


def crossings(times: np.ndarray, share: np.ndarray, first: float = 40.0) -> list[float]:
    """When a car passed the timing line (its lap share wrapped from 1 to 0), ignoring the getaway."""
    out = []
    for i in np.flatnonzero((share[:-1] > 0.7) & (share[1:] < 0.3)):
        before, after = 1 - share[i], share[i + 1]
        t = times[i] + (times[i + 1] - times[i]) * before / max(1e-9, before + after)
        if t > first and (not out or t - out[-1] > 30):
            out.append(float(t))
    return out


def launched(t: np.ndarray) -> np.ndarray:
    """Metres a car has usually covered `t` seconds after a standing start (up to six)."""
    return np.interp(t, *zip(*LAUNCH))


# ─── driving through holes ────────────────────────────────────────────────────

def lap_clock(progress: np.ndarray, profile: np.ndarray) -> np.ndarray:
    """Progress in laps to elapsed share of lap time: the inverse of the lap's rhythm."""
    x = np.asarray(progress, dtype=float)
    steady = profile + np.linspace(0, 1, len(profile)) * 1e-9  # strictly increasing, so it can be inverted
    return np.floor(x) + np.interp(x - np.floor(x), steady, np.linspace(0, 1, len(profile)))


def drive(moments: list[tuple[float, float]], times: np.ndarray, profile: np.ndarray) -> np.ndarray:
    """Progress in laps at `times`, given (time, progress) moments that are known.

    Between two moments the car keeps the rhythm of a normal lap, sped up or
    slowed down as a whole so it arrives when it really did.
    """
    kept: list[tuple[float, float]] = []
    for t, x in sorted(moments):
        if not kept or t - kept[-1][0] >= 1e-6:
            kept.append((t, max(x, kept[-1][1]) if kept else x))
    c = np.interp(times, [t for t, _ in kept], lap_clock(np.array([x for _, x in kept]), profile))
    return np.floor(c) + np.interp(c - np.floor(c), np.linspace(0, 1, len(profile)), profile)


def spaced(*groups: list[tuple[float, float]], apart: float = APART) -> list[tuple[float, float]]:
    """Known (time, progress) moments merged in time order. Earlier groups win where two are within `apart` seconds."""
    kept: list[tuple[float, float]] = []
    for group in groups:
        for t, x in group:
            i = bisect_left(kept, (t, x))
            if (i == 0 or t - kept[i - 1][0] >= apart) and (i == len(kept) or kept[i][0] - t >= apart):
                kept.insert(i, (t, x))
    return kept


def agree(moments: list[tuple[float, float]], certain: set[float], profile: np.ndarray, lap_time: float) -> list[tuple[float, float]]:
    """Drop moments no car could link: backwards, or more than FASTEST times quicker than the best lap's rhythm.

    `certain` holds the times that must stay (where the real feed picks up again).
    """
    moments = sorted(moments)
    clock = lap_clock(np.array([x for _, x in moments]), profile) * lap_time if moments else np.array([])
    keep = list(range(len(moments)))

    def misfit(i: int, j: int) -> float:
        gone, took = clock[j] - clock[i], moments[j][0] - moments[i][0]
        return max(-gone, gone - FASTEST * took)  # seconds of lap that don't fit

    def misfit_without(at: int) -> float:
        around = [keep[q] for q in range(max(0, at - 2), min(len(keep), at + 3)) if q != at]
        return sum(max(0.0, misfit(i, j)) for i, j in zip(around, around[1:]))

    k = 0
    while k < len(keep) - 1:
        options = [at for at in (k, k + 1) if moments[keep[at]][0] not in certain] if misfit(keep[k], keep[k + 1]) > 0.15 else []
        if options:
            keep.pop(min(options, key=misfit_without))
            k = max(0, k - 1)
        else:
            k += 1
    return [moments[i] for i in keep]


# ─── late, skipping and frozen feeds ──────────────────────────────────────────

def skips(times: np.ndarray, laps: np.ndarray, length: float, slack: float = 12.0) -> list[tuple[float, float]]:
    """[(time, metres too far)] where a car moved further in half a second than it possibly could."""
    every = max(1, int(round(0.5 / (times[1] - times[0]))))
    t = times[::every]
    extra = np.abs(np.diff(laps[::every])) * length - TOP_SPEED * np.diff(t)
    return [(float(t[i + 1]), float(extra[i])) for i in np.flatnonzero(extra > slack)]


def drivable(laps: np.ndarray, length: float) -> np.ndarray:
    """The smoothest progress through these positions that a real car could have driven.

    A least-squares fit that weighs distance from the positions against changes
    of speed. Where the result still speeds up or brakes harder than any car
    can, the positions must be wrong (the feed likes to show a car half a second
    ahead and then put it back), so they count for less and the fit is redone.
    """
    y, n = laps * length, len(laps)
    bands = np.stack([np.ones(n), np.full(n, -4.0), np.full(n, 6.0)])  # of the matrix that sums squared changes of speed
    bands[2, [0, -1]], bands[2, [1, -2]], bands[1, [1, -1]] = 1, 5, -2
    trust, near = np.ones(n), np.ones(n)
    for attempt in range(12):
        weight = trust * near
        x = solveh_banded(STIFF * bands + [np.zeros(n), np.zeros(n), weight], weight * y)
        near = 1 / (1 + ((y - x) / 3) ** 2)
        push = np.pad(np.diff(x, 2), 1) * FINE_HZ ** 2
        wrong = (push > PULL) | (push < -BRAKE)
        if attempt > 2 and not wrong.any():
            break
        if attempt > 1:
            trust[maximum_filter1d(wrong, 3 * FINE_HZ + 1)] /= 3
    return np.maximum.accumulate(x) / length


def steady_delay(readings: list[tuple[float, float]], half_window: float = 9.0, least: int = 4) -> tuple[np.ndarray, np.ndarray]:
    """(times, how late the feed was) from many cars' (time, lateness) readings.

    The feed falls behind for every car at once, so the median of the readings
    around each moment tells a late feed from one car's odd sector time.
    """
    if not readings:
        return np.array([0.0]), np.array([0.0])
    m = np.array(sorted(readings))
    out = np.zeros(len(m))
    for i, t in enumerate(m[:, 0]):
        near = m[np.searchsorted(m[:, 0], t - half_window):np.searchsorted(m[:, 0], t + half_window, "right"), 1]
        out[i] = np.median(near) if len(near) >= least else 0.0
    return m[:, 0], out


def last_movement(times: np.ndarray, laps: np.ndarray, length: float, min_speed: float = 8.0, hold: float = 5.0) -> float | None:
    """When the car was last driving (faster than `min_speed` for `hold` seconds), or None if it never was.

    Jumps don't count: a retired car's position can leap later on, when it is craned away or the feed resets.
    Nor does a ride on a recovery truck: after standing for a while, and never at any speed (Leclerc, Monza 2026).
    """
    speed = np.abs(np.diff(laps)) * length / (times[1] - times[0])
    runs = [(a, b) for a, b in stretches((speed > min_speed) & (speed < TOP_SPEED + 25)) if times[b] - times[a] >= hold]
    for k in range(len(runs) - 1, 0, -1):
        if max(np.percentile(speed[a:b], 90) for a, b in runs[k:]) > CARRIED:
            break
        if times[runs[k][0]] - times[runs[k - 1][1]] > COLLECTED:
            runs = runs[:k]
    return float(times[runs[-1][1]]) if runs else None


# ─── one race ─────────────────────────────────────────────────────────────────

@dataclass
class Circuit:
    """The track and the pit lane, and where the timing points and the grid are, as shares of a lap."""
    track: Road
    profile: np.ndarray                    # the rhythm of a fast lap
    timing: float                          # where a lap starts
    sectors: list[float]                   # where sectors one and two end
    grid: float = 0.0                      # pole position; it can be well past the line (Silverstone)
    lane: Lane | None = None

    @property
    def length(self) -> float:
        return self.track.length

    def place(self, laps: np.ndarray, pit_laps: list[int]) -> np.ndarray:
        """[n, 3] positions of a car, from its progress and the laps it ended in the pit lane. The site does the same."""
        out = self.track.at(laps)
        if self.lane:
            lap, part = self.lane.reach(laps)
            inside = (part >= 0) & (part <= 1) & np.isin(lap, pit_laps)
            out[inside] = self.lane.road.at(part[inside])
        return out


@dataclass
class Car:
    """One car's positions: as the feed has them, and at every working time."""
    sampled: np.ndarray                    # [n, 3]: time, laps, 1 in the pit lane
    laps: np.ndarray
    in_lane: np.ndarray
    seen: np.ndarray                       # whether the feed says where the car was
    trusted: np.ndarray                    # and whether it can be believed

    @classmethod
    def read(cls, track: Road, lane: Lane | None, samples: np.ndarray, times: np.ndarray) -> "Car":
        no, yes = np.zeros(len(times), dtype=bool), np.ones(len(times), dtype=bool)
        if len(samples) < 2:
            return cls(np.zeros((0, 3)), np.zeros(len(times)), no, no.copy(), yes)
        laps, in_lane, away = follow(track, lane, samples)
        if (away > OFF_ROAD).any():
            return cls.read(track, lane, samples[away <= OFF_ROAD], times)
        t = samples[:, 0]
        fine = savgol_filter(np.interp(times, t, laps), JITTER, 3)
        return cls(np.column_stack([t, laps, in_lane]), fine, np.interp(times, t, in_lane) > 0.5, known(t, times), yes)


def grid_slot(race, circuit: Circuit, n: int, grid: list[int]) -> float:
    """Where a car lines up, as a signed share of a lap from the timing line."""
    return circuit.grid - SLOT * grid.index(race.index[n]) / circuit.length


def pole_position(race, length: float, cars: dict[int, Car], grid: list[int]) -> float | None:
    """Where pole position is, as a signed share of a lap from the timing line, from the cars waiting on the grid.

    Grid slots are 8 m apart, so every car gives an estimate. When they
    disagree (a wet race, a feed that updates late) the front three decide.
    A race that began behind the safety car may have queued in the pit lane, so
    its grid is looked for at the standing start that followed, if there was
    one. (Its `green` is when the leader next crosses the line.)
    """
    ready = race.green - 6 if race.green else 1.0
    poles = []
    for place, i in enumerate(grid):
        a = cars[race.numbers[i]].sampled
        a = a[a[:, 2] == 0]
        still = a[(a[:, 0] > ready - 8) & (a[:, 0] <= ready)]
        still = still[still[:, 0] > still[-1, 0] - 2] if len(still) else still
        first = a[(a[:, 0] > ready) & (a[:, 0] < 2.5)][:1]
        if len(still) and np.ptp(still[:, 1]) * length < 3:
            poles.append(around_zero(still[-1, 1]) * length + SLOT * place)
        elif len(first) and not len(still):  # a feed that begins late (2026 Monaco): allow for the start
            poles.append(around_zero(first[0, 1]) * length - launched(first[0, 0]) + SLOT * place)
    if len(poles) < 3:
        return None
    every = np.array(poles)
    if np.percentile(np.abs(every - np.median(every)), 80) < 10:
        return float(np.median(every)) / length
    return float(np.median(every[:3])) / length


def own_track(race, times: np.ndarray, samples: dict[int, np.ndarray], laps: list[dict], window) -> Road | None:
    """The track from this race's own clean laps, or None if too few are complete."""
    if len(laps) < 4:
        return None
    paths = []
    for l in laps:
        a, (lo, hi) = samples[l["driver_number"]], window(l)
        paths.append(savgol_filter(np.stack([np.interp(times[lo:hi], a[:, 0], a[:, k]) for k in (1, 2, 3)], axis=1), JITTER, 3, axis=0))
    track = rough_track(paths)
    if np.percentile(track.find(np.concatenate(paths))[1], 95) > 12:
        return None  # laps that don't agree on where the track is
    return track


def read_circuit(race, times: np.ndarray, samples: dict[int, np.ndarray], grid: list[int], other) -> tuple[Circuit, dict[int, Car]]:
    """The circuit and every car's position on it. `other()` gives the same circuit from another season, or None."""
    seen = {n: known(samples[n][:, 0], times) for n in race.numbers}
    index = lambda t: int(round((t - times[0]) * FINE_HZ))  # noqa: E731

    def window(l: dict) -> tuple[int, int]:
        start, clock = race.lap_time(l["date_start"]), race.lap_starts[l["driver_number"]]
        start = min(clock, key=lambda t: abs(t - start) if not np.isnan(t) else np.inf)  # the corrected start of this lap
        return index(start), index(start + l["lap_duration"])

    def complete(l: dict) -> bool:
        """Whether positions are known for the whole lap, without the feed falling behind or catching up during it."""
        n, (lo, hi) = l["driver_number"], window(l)
        if lo < 0 or hi - lo <= 200 or hi >= len(times) or not seen[n][lo:hi].all():
            return False
        half_second = FINE_HZ // 2
        x, y = (np.interp(times[lo:hi:half_second], samples[n][:, 0], samples[n][:, k]) for k in (1, 2))
        return bool(np.hypot(np.diff(x), np.diff(y)).max() < TOP_SPEED / 2 + 12)

    def racing(n: int) -> np.ndarray:
        """A car's positions while moving and nowhere near the pits. Cars queueing there under a red flag would pull the track over."""
        a = samples[n]
        use = np.interp(a[:, 0], times, seen[n]) > 0.5
        use[1:] &= np.hypot(*np.diff(a[:, 1:3], axis=0).T) > 0.5
        for enters, leaves, *_ in race.stops.get(n, []):
            use &= (a[:, 0] < enters - 20) | (a[:, 0] > leaves + 20)
        return a[use, 1:]

    laps = clean_laps(race.laps, complete)
    own = own_track(race, times, samples, laps, window)
    if own is None and other() is None:
        raise RuntimeError("position feed is incomplete and no other season has this circuit yet")
    points = np.concatenate([racing(n) for n in race.numbers if len(samples[n]) > 1])
    if np.median((own or other().track).find(points[::40])[1]) > 12:
        raise RuntimeError("the track doesn't line up with this race's positions")
    track = refine(own or other().track, points)
    lane = pit_lane(track, [a[(a[:, 0] > s[0] - 20) & (a[:, 0] < s[1] + 20)] for n, a in samples.items() for s in race.stops.get(n, []) if s[1] < race.flag])
    if lane is None and getattr(other(), "lane", None):  # the feed can keep cars on the track all through their stops (2026 China)
        lane = other().lane.beside(track)
    cars = {n: Car.read(track, lane, samples[n], times) for n in race.numbers}
    if lane and not lane.timed:
        lane.timed = timing_lines(race, times, cars, track.length) or [lane.start, lane.end]

    if own:
        spots, fast = defaultdict(list), []
        for l in laps:
            x, lo, hi = cars[l["driver_number"]].laps, *window(l)
            fast.append(x[lo:hi + 1])
            for name, after in (("timing", 0), ("s1", l.get("duration_sector_1")), ("s2", (l.get("duration_sector_1") or 0) + (l.get("duration_sector_2") or 0) if l.get("duration_sector_1") and l.get("duration_sector_2") else None)):
                if after is not None:
                    spots[name].append(np.interp(times[lo] + after, times, x))
        middle = lambda shares: float(np.median(around_zero(np.array(shares) - shares[0])) + shares[0]) % 1  # noqa: E731
        circuit = Circuit(track, rhythm(fast), float(around_zero(middle(spots["timing"]))), [middle(spots["s1"]), middle(spots["s2"])], lane=lane)
    else:
        circuit = replace(other(), track=track, lane=lane)
    pole = pole_position(race, circuit.length, cars, grid)
    circuit.grid = pole if pole is not None else getattr(other(), "grid", 0.0)
    return circuit, cars


def timing_lines(race, times: np.ndarray, cars: dict[int, Car], length: float) -> list[float] | None:
    """Where in the pit lane stops are timed from and to, from where cars were when the timing says they came and went.

    The message with a stop's time can be late (2026 Australia: most of them),
    but how long it took is measured. So the end of the pit lane is where most
    messages agree it is, and the start a stop's length before a car got there.
    """
    index = lambda t: int(np.clip(round((t - times[0]) * FINE_HZ), 0, len(times) - 1))  # noqa: E731
    stops = [(cars[n], enters, leaves) for n, all_stops in race.stops.items() for enters, leaves, *_ in all_stops if leaves < race.flag and leaves - enters < 90]
    outs = np.sort([around_zero(car.laps[index(leaves)]) for car, _, leaves in stops if car.seen[index(leaves)]])
    agreeing = np.searchsorted(outs, outs + 20 / length, "right") - np.arange(len(outs))
    if agreeing.max(initial=0) < 3:
        return None
    end = float(np.median(outs[agreeing.argmax():][:agreeing.max()]))
    starts = []
    for car, enters, leaves in stops:
        passed = times[1:][np.diff(np.floor(car.laps - end)) > 0]
        for t in [t for t in passed if leaves - 60 < t < leaves + 3 and car.in_lane[index(t)]][-1:]:
            if car.seen[index(t - (leaves - enters))]:
                starts.append(around_zero(car.laps[index(t - (leaves - enters))]))
    return [float(np.median(starts)), end] if starts else None


def complete_lap_starts(race, times: np.ndarray, cars: dict[int, Car]) -> int:
    """Read missing lap start times off the positions (2025 Miami has none before lap 25). Returns how many."""
    if not any(np.isnan(v).any() for v in race.lap_starts.values()):
        return 0
    passed = {n: crossings(times[::4], cars[n].laps[::4] % 1) for n in race.lap_starts if cars[n].seen.any()}
    late = [min(c - t for c in passed[n] if abs(c - t) < 3) for n, v in race.lap_starts.items() if n in passed
            for t in v[1:-1] if not np.isnan(t) and any(abs(c - t) < 3 for c in passed[n])]
    delay = float(np.median(late)) if late else 0.0
    filled = 0
    for n, v in race.lap_starts.items():
        cross = [c - delay for c in passed.get(n, [])]
        for k in np.flatnonzero(np.isnan(v)):
            if k - 1 < len(cross):  # the first crossing begins lap two
                v[k] = cross[k - 1]
                filled += 1
        ok = ~np.isnan(v)
        race.lap_starts[n] = np.maximum.accumulate(np.interp(np.arange(len(v)), np.flatnonzero(ok), np.array(v)[ok])).tolist()
    return filled


def settle_stops(race, circuit: Circuit, times: np.ndarray, cars: dict[int, Car]) -> None:
    """Match pit stops to the visits to the pit lane that positions show, and work out which lap each one ended.

    A stop's message can be late (2025 Spain, Tsunoda: 276 s) or never come at
    all (2026 Australia, Norris and Verstappen). Messages and positions both run
    late, never early, so whichever has the car leaving first is right.
    """
    for n in race.numbers if circuit.lane else []:
        car, visits = cars[n], []
        lap = circuit.lane.reach(car.laps)[0]
        timed = car.in_lane & car.seen & (car.laps - lap >= circuit.lane.timed[0]) & (car.laps - lap <= circuit.lane.timed[1])
        for k in np.unique(lap[timed]):
            at = np.flatnonzero(timed & (lap == k))
            if times[at[0]] > 0 and car.laps[at[-1]:].max() > k + circuit.lane.timed[1]:  # drove in, and out again
                visits.append((float(times[at[0]]), float(times[at[-1]])))
        stops = []
        for enters, leaves, _, stopped in race.stops.get(n, []):
            took = leaves - enters
            for visit in [v for v in visits if leaves - 400 < v[1] < leaves + 1][-1:]:
                if leaves - visit[1] < 100 or abs(visit[1] - visit[0] - took) < 3:
                    visits.remove(visit)
                    leaves = visit[1] if leaves - visit[1] > 1 else leaves
            stops.append((leaves - took, leaves, stopped))
        stops += [(came, left, None) for came, left in visits if left < race.flag]
        race.stops[n] = [(enters, leaves, race.lap_of_stop(n, enters, leaves), stopped) for enters, leaves, stopped in sorted(stops, key=lambda x: x[0])]


def timing_anchors(race, circuit: Circuit, n: int, grid: list[int]) -> list[tuple[float, float]]:
    """Moments when a car's progress (in laps) is known from timing alone."""
    v = race.lap_starts.get(n, [])
    slot = grid_slot(race, circuit, n, grid)
    anchors = [(-60.0, slot)] + [(t, slot + metres / circuit.length) for t, metres in (LAUNCH[:1] if race.green else LAUNCH)]
    stops = [s for s in race.stops.get(n, []) if circuit.lane and 0 < s[2] < len(v)]
    for enters, leaves, lap, _ in stops:  # the lap ends in the pit lane, where the timing line can be somewhere else
        anchors += [(enters, lap + circuit.lane.timed[0]), (leaves, lap + circuit.lane.timed[1])]
    for k, start in enumerate(v[:-1]):
        if k and not any(s[0] - 5 < start < s[1] + 5 for s in stops):
            anchors.append((start, k + circuit.timing))
        if k in race.sectors.get(n, {}) and v[k + 1] - start < 200:
            s1, s2 = race.sectors[n][k]
            anchors += [(t, x) for t, x in ((start + s1, k + circuit.sectors[0]), (start + s1 + s2, k + circuit.sectors[1]))
                        if not any(s[0] - 5 < t < s[1] + 5 for s in stops)]
    if len(v) > 1 and v[-1] - v[-2] > 40:  # otherwise the last lap was never finished
        anchors.append((v[-1], len(v) - 1 + circuit.timing))
        if race.cars[race.index[n]]["finish"].isdigit():
            anchors.append((v[-1] + 120, len(v) - 1 + circuit.timing + 0.9))  # an easy lap back to the pits
    for a, b, _ in race.red_flags():
        if any(s[0] < b and s[1] > a for s in stops):
            continue  # waited in the pit lane, already covered
        lap = np.floor(float(drive(anchors, np.array([a]), circuit.profile)[0]) - circuit.timing)
        anchors = [x for x in anchors if not a < x[0] < b - 5] + [(a + min(110, (b - a) / 3), lap + 0.985), (b - 2, max(lap + 0.985, lap + 1 + slot))]
    return sorted(anchors)


def distrust(race, circuit: Circuit, times: np.ndarray, cars: dict[int, Car], grid: list[int]) -> float:
    """Clear `seen` and `trusted` wherever a position can't be right, so those stretches are driven from timing instead.

    OpenF1's positions sometimes fall a few seconds behind for the whole field,
    then snap back; left alone, cars would freeze and teleport. Returns the
    worst delay in seconds.
    """
    index = lambda t: int(np.clip(round((t - times[0]) * FINE_HZ), 0, len(times) - 1))  # noqa: E731
    clock_of = lambda x: float(lap_clock(np.array([x]), circuit.profile)[0]) * lap_time  # noqa: E731
    lap_time = float(np.median(np.concatenate([np.diff(v)[1:-1] for v in race.lap_starts.values() if len(v) > 5])))
    waiting = race.red_flags()
    anchors = {n: [(t, x) for t, x in timing_anchors(race, circuit, n, grid) if t > 6] for n in race.numbers}
    readings, own = [], defaultdict(list)
    for n, moments in anchors.items():
        for t, x in moments:
            if t < race.flag and cars[n].seen[index(t)]:
                f = cars[n].laps[index(t)]
                readings.append((t, clock_of(x) - clock_of(f + round(x - f))))
                if not any(a < t < b + 5 for a, b, _ in waiting):
                    own[n].append(readings[-1])
    when, delay = steady_delay(readings)

    for n, car in cars.items():
        def forget(start: float, end: float) -> None:
            car.trusted[index(start):index(end) + 1] = False

        moments = [0.0] + [t for t, _ in anchors[n]]
        behind = np.interp(moments[1:], when, delay)  # a feed can't run early; far "ahead" means it's scrambled
        for a, b in stretches(np.concatenate([[False], (behind > LATE) | (behind < -SCRAMBLED)])):
            forget(moments[a - 1], moments[min(b, len(moments) - 1)])
        for a, b in stretches([abs(by) > ASTRAY for _, by in own[n]]):
            if b - a > 1:  # this car alone went astray: its feed froze while it drove on (2025 Bahrain, Russell)
                forget(own[n][a - 1][0] if a else 0.0, own[n][b][0] if b < len(own[n]) else times[-1])
        jumps = [(t, metres) for t, metres in skips(times, car.laps, circuit.length) if car.seen[index(t)] or car.seen[index(t - 1)]]
        for t, metres in jumps:  # the bigger the jump, the longer the car had been running late; it can take more than one to catch up
            around = 2 + min(23, metres / 15)
            forget(t - around, t + around)
        if jumps and jumps[0][0] < 30:  # the feed was stuck before the start
            forget(times[0], jumps[0][0])
        if not race.green:  # or had the car somewhere it couldn't be yet
            k = np.arange(index(6))
            gone = around_zero(car.laps[k] - grid_slot(race, circuit, n, grid)) * circuit.length
            wrong = (times[k] < 0) & (np.abs(gone) > 150) & ~car.in_lane[k]  # elsewhere on the track (2026 China, Pérez)
            if not car.seen[:index(0) + 1].any():  # first seen after the start (2026 Monaco)
                wrong |= (np.abs(gone) < 150) & ((gone < -12) | (gone > 1.4 * launched(times[k]) + 12))
            wrong = np.flatnonzero(wrong & car.seen[k])
            if len(wrong):
                forget(times[0], times[wrong[-1]] + 0.5)
        # A short stretch the feed calls fine, but nowhere near where timing puts the car, is a stuck reading.
        by_timing = drive(timing_anchors(race, circuit, n, grid), times, circuit.profile)
        clock = np.array(race.lap_clock(n))
        lap = np.clip(np.searchsorted(clock, times, "right") - 1, 0, None)
        steady = np.append(np.diff(clock), np.inf)[lap] < 1.15 * lap_time  # on slower laps timing can't say where within a sector the car is
        for a, b in stretches(car.seen & car.trusted):
            if b - a < 60 * FINE_HZ and times[b - 1] < race.flag and steady[a:b].all() and np.median(np.abs(around_zero(by_timing[a:b] - car.laps[a:b]))) > 0.07:
                car.trusted[a:b] = False
        car.seen &= car.trusted
    return float(np.abs(delay).max())


def count_laps(car: Car, times: np.ndarray, clock: list[float], best: float) -> None:
    """Number the laps of each stretch of readings. Within one, the car's own movement counts them; across a hole, the lap clock does."""
    end = None
    for a, b in stretches(car.seen):
        if end is not None and (times[a] - times[end] < 30 or times[a] > clock[-1]):  # less than a lap, or after the last timed one
            done = max(car.laps[end], len(clock) - 1 if times[a] > clock[-1] else 0)
            lap = np.ceil(done - 0.05 - car.laps[a])
        else:
            k = np.arange(a, b, 4)
            moving = k[np.abs(np.gradient(car.laps)[k]) * FINE_HZ * best > 0.2]  # or an hour in the pit lane outvotes the laps before it
            k = moving if len(moving) > 10 else k
            lap = np.round(np.median(laps_driven(clock, times[k], car.laps[k] % 1, best) - car.laps[k]))
        car.laps[a:b] += lap
        end = b - 1


def widen(car: Car, times: np.ndarray, clock: list[float], best: float, a: int, b: int, most: float = 60.0) -> tuple[int, int]:
    """Grow the hole [a, b) until a car could have driven from one end of it to the other.

    Just before the feed loses a car it can be wrong about it: in Malaysia in
    2026 it showed Lawson driving off while the whole grid stood waiting. The
    end that fits the lap clock worse gives way.
    """
    if a == 0 or b >= len(times):
        return a, b
    misfit = lambda i, j: np.maximum((car.laps[i] - car.laps[j]) * best, (car.laps[j] - car.laps[i]) * best - FASTEST * (times[j] - times[i]))  # noqa: E731
    if misfit(a - 1, b) < 2:
        return a, b
    ends = np.array([a - 1, b])
    before = np.subtract(*strain(clock, times[ends], car.laps[ends], best)) > 0
    k = ends[0] - np.arange(1, int(most * FINE_HZ)) if before else ends[1] + np.arange(1, int(most * FINE_HZ))
    k = k[(k >= 0) & (k < len(times))]
    k = k[:len(k) if car.seen[k].all() else np.argmin(car.seen[k])]  # as far as this stretch of readings goes
    fits = np.flatnonzero((misfit(k, b) if before else misfit(a - 1, k)) < 0.5)
    if not len(fits):
        return a, b
    a, b = (int(k[fits[0]]) + 1, b) if before else (a, int(k[fits[0]]))
    car.seen[a:b] = False
    return a, b


def fill_holes(race, circuit: Circuit, times: np.ndarray, cars: dict[int, Car], grid: list[int]) -> tuple[dict, dict]:
    """Drive cars along the track wherever the feed went quiet.

    Returns ({code: [[from, to], ...]} for stretches without any reading,
    {"timing": share of car-time in them, "points": share between fixed points}).
    """
    gaps, missing, between, total = {}, 0.0, 0.0, 0.0
    best = min(b - a for v in race.lap_starts.values() for a, b in zip(v[1:-1], v[2:]) if b - a > 40)
    for i, n in enumerate(race.numbers):
        car, anchors, clock = cars[n], timing_anchors(race, circuit, n, grid), race.lap_clock(n)
        finish, by_timing = clock[-1], drive(anchors, times, circuit.profile)
        count_laps(car, times, clock, best)
        for a, b in stretches(~car.seen):
            a, b = widen(car, times, clock, best, a, b)
            ends = [j for j in (a - 1, b) if 0 <= j < len(times)]
            until = times[min(b, len(times) - 1)]
            certain = [(float(times[j]), float(car.laps[j])) for j in ends]
            if a == 0:  # on the grid, unless it was seen somewhere else before the start
                certain += [x for x in anchors if x[0] <= 0] if until > 0 else [(-60.0, certain[0][1])]
            # lone positions in the hole: where the car was as it passed one of the feed's fixed points
            t, laps, _ = car.sampled[(car.sampled[:, 0] > times[a]) & (car.sampled[:, 0] < until)].T
            laps = laps_driven(clock, t, laps % 1, best) if len(t) else laps
            fine = (np.abs(laps - np.interp(t, times, by_timing)) < 0.35) & (np.interp(t, times, car.trusted) == 1)
            points = list(zip(t[fine].tolist(), laps[fine].tolist()))

            must = {t for t, _ in certain}
            moments = agree(spaced(certain, [x for x in anchors if times[a] < x[0] < until], points), must, circuit.profile, best)
            if b >= len(times) and (not moments or moments[-1][0] < times[a]):  # nothing more is known: drive on if there's time to, else stay
                moments = agree(moments + ([x for x in anchors if x[0] > times[a]][-1:] or anchors[-1:]), must, circuit.profile, best)
            laps = drive(moments, times[a:b], circuit.profile)
            for j in ends:  # ease away from, and back onto, where the car really was
                off, over = car.laps[j] - drive(moments, times[j:j + 1], circuit.profile)[0], (times[b - 1] - times[a]) / 2
                laps += off * np.clip(1 - np.abs(times[a:b] - times[j]) / max(1.5, min(abs(off) * circuit.length / 20, over)), 0, 1)
            car.laps[a:b] = laps

            lo, hi = max(0.0, float(times[a])), min(float(times[b - 1]), race.flag, max(finish, 1.0))
            if hi <= lo:
                continue
            marks = [lo] + [t for t, _ in points if lo < t < hi] + [hi]
            empty = [[round(x, 1), round(y, 1)] for x, y in zip(marks, marks[1:]) if y - x > MAX_GAP]
            if empty:
                gaps.setdefault(race.cars[i]["code"], []).extend(empty)
            alone = sum(y - x for x, y in empty)
            missing, between = missing + alone, between + ((hi - lo - alone) if len(marks) > 2 else 0.0)
        total += min(max(finish, 1.0), race.flag)
    return gaps, {"timing": round(missing / max(total, 1.0), 3), "points": round(between / max(total, 1.0), 3)}


def pit_laps(car: Car, lane: Lane | None, stops: list[tuple], shown: bool) -> list[int]:
    """The laps a car ended in the pit lane: from the feed if it has `shown` anyone there, or else from the car's stops."""
    if lane is None:
        return []
    lap, part = lane.reach(car.laps)
    beside, timed = (part >= 0) & (part <= 1), (car.laps - lap > lane.timed[0]) & (car.laps - lap < lane.timed[1])
    out = []
    for k in np.unique(lap[beside]).tolist():
        for where in (timed, beside):  # surest between the timing lines; before them a car can be off on the grass
            seen = car.in_lane[where & car.seen & (lap == k)]
            if len(seen) > FINE_HZ / 2:
                break
        if seen.mean() > 0.5 if shown and len(seen) > FINE_HZ / 2 else any(s[2] == k for s in stops):
            out.append(k)
    return out


def build(race, raw: dict[int, np.ndarray], grid: list[int], lead_in: float, other) -> tuple[np.ndarray, Circuit, dict]:
    """([cars, times] of laps driven at FINE_HZ, the circuit, what else was found out along the way).

    `race` holds the timing side (see scripts/export_replay.py), `raw` each
    car's samples, `grid` the cars in starting order, and `other()` finds the
    same circuit in another season for what this race's feed can't show.
    """
    times = np.arange(-float(lead_in), float(race.end) + 1e-9, 1 / FINE_HZ)
    samples = {n: thaw(raw[n]) if len(raw.get(n, ())) > 50 else np.zeros((0, 4)) for n in race.numbers}
    circuit, cars = read_circuit(race, times, samples, grid, cache(other))
    restored = complete_lap_starts(race, times, cars)
    settle_stops(race, circuit, times, cars)
    worst = distrust(race, circuit, times, cars, grid)
    gaps, filled = fill_holes(race, circuit, times, cars, grid)
    out = []
    for n in race.numbers:
        moved = last_movement(times, cars[n].laps, circuit.length)
        # Cars still running at the flag have no retirement time.
        out.append(None if moved is not None and moved > race.flag - 20 else 0 if moved is None else round(moved + 3, 1))
    laps = np.stack([drivable(cars[n].laps, circuit.length) for n in race.numbers])
    shown = any((car.in_lane & car.seen).any() for car in cars.values())
    return laps, circuit, {"out": out, "pitLaps": [pit_laps(cars[n], circuit.lane, race.stops.get(n, []), shown) for n in race.numbers],
                           "gaps": gaps, "filled": filled, "lapsRestored": restored, "feedDelay": round(worst, 1)}
