"""Race replays as static files: how positions are packed, and the story around them.

Each car is one number twice a second: how many laps it has driven. Together
with the shape of the track and the pit lane, and the laps it ended in the
pits, that says exactly where it was. A full race packs to about 200 KB.
utils/positions.py works the numbers out; the site turns them back into places.

Times are seconds from lights out.
"""
from __future__ import annotations

import gzip
from datetime import datetime
from functools import cache

import numpy as np

from .positions import seconds

HZ = 2                 # stored samples per second
PER_LAP = 25_000       # stored steps per lap: 13 cm at Monaco, 28 cm at Spa
LEAD_IN = 10           # seconds on the grid before lights out
RUN_OUT = 60           # seconds after the last car takes the flag
COMPOUNDS = {"SOFT": "S", "MEDIUM": "M", "HARD": "H", "INTERMEDIATE": "I", "WET": "W"}


# ─── packing ──────────────────────────────────────────────────────────────────

def to_steps(laps: np.ndarray, every: int) -> np.ndarray:
    """[cars, samples] whole numbers to store, from [cars, times] of laps driven."""
    return np.round(laps[:, ::every] * PER_LAP).astype(np.int64)


def pack(steps: np.ndarray) -> bytes:
    """Gzip [cars, samples] whole numbers.

    A moving car's position is nearly a straight-line continuation of the last
    two samples, so the change in its change is small. Storing that as int16,
    one car at a time with low and high bytes split, compresses best.
    Mirrored by frontend/src/replay/decode.js.
    """
    second = np.diff(np.diff(steps, axis=1, prepend=0), axis=1, prepend=0)
    if np.abs(second).max(initial=0) > 32767:
        raise ValueError("position jump too large to pack")
    return gzip.compress(np.frombuffer(second.astype("<i2").tobytes(), np.uint8).reshape(-1, 2).T.tobytes(), 9, mtime=0)


def unpack(data: bytes, cars: int, samples: int) -> np.ndarray:
    raw = np.frombuffer(gzip.decompress(data), np.uint8).reshape(2, -1).T.tobytes()
    second = np.frombuffer(raw, "<i2").reshape(cars, samples).astype(np.int64)
    return np.cumsum(np.cumsum(second, axis=1), axis=1)


# ─── race story ───────────────────────────────────────────────────────────────

def caution_periods(race_control: list[dict], t0: datetime, end: float, leader_laps: list[float]) -> list[list]:
    """[start, end, "SC" | "VSC" | "RED"] periods from race-control messages.

    A safety car ends when the leader starts the lap after "in this lap"; a red
    flag ends when the session is resumed.
    """
    periods: list[list] = []
    current: list | None = None

    def close(t: float) -> None:
        nonlocal current
        if current and t > current[0]:
            periods.append([round(current[0], 1), round(min(t, end), 1), current[1]])
        current = None

    ending: float | None = None
    for r in sorted(race_control, key=lambda r: r["date"]):
        t, text = seconds(r["date"], t0), (r.get("message") or "").upper()
        if t < 0 or t > end:
            continue
        if ending is not None and t >= ending:
            close(ending)
            ending = None
        virtual = "VSC" in text or "VIRTUAL" in text
        if r.get("flag") == "RED" or (r.get("category") == "SessionStatus" and any(w in text for w in ("ABORTED", "SUSPENDED", "STOPPED"))):
            if current and current[1] == "RED":
                continue
            close(t)
            current, ending = [t, "RED"], None
        elif r.get("category") == "SafetyCar" and "DEPLOYED" in text:
            kind = "VSC" if virtual else "SC"
            if not current or current[1] != kind:
                close(t)
                current = [t, kind]
            ending = None
        elif r.get("category") == "SafetyCar" and virtual and "ENDING" in text:
            ending = t + 12
        elif r.get("category") == "SafetyCar" and "IN THIS LAP" in text:
            ending = next((s for s in leader_laps if s > t), t + 60)
        elif current and current[1] == "RED" and (r.get("category") == "SessionStatus" and ("RESUMED" in text or "STARTED" in text)):
            close(t)
    if current:
        close(ending if ending is not None else end)
    return periods


def on_track_passes(overtakes: list[dict], t0: datetime, apart, busy, cautions: list[list], held, first: float = 45.0) -> list[list]:
    """[t, passer, passed, new position] for real passes, best guess.

    OpenF1 lists every change of order, including pit stops, retirements and
    laps behind the safety car. A real pass has both cars within ~100 m of each
    other, neither in the pits, under green, and still holds a few seconds later.
    `apart(a, b, t)` is the distance between two cars in metres, None if one is out.
    """
    out = []
    for o in sorted(overtakes, key=lambda o: o["date"]):
        t, a, b = seconds(o["date"], t0), o["overtaking_driver_number"], o["overtaken_driver_number"]
        if t < first or any(s - 2 <= t <= e + 2 for s, e, _ in cautions) or busy(a, t) or busy(b, t):
            continue
        gap = apart(a, b, t)
        if gap is None or gap > 100 or not held(a, b, t):
            continue
        out.append([round(t, 1), a, b, o["position"]])
    return out


def tyre_stints(stints: list[dict], stops: list[int]) -> list[list]:
    """[compound, first lap, laps already on them] for each set of tyres. `stops` are the laps that ended with a pit stop.

    OpenF1's own first lap is one too early where the pits come before the
    timing line (Monaco), and can be far off (2025 Miami), so it is taken from
    the stop where the tyres went on. Which stop that was isn't always obvious:
    a penalty is a stop without new tyres, a race that starts behind the safety
    car lets everyone change without one (2025 Belgium), and some of the feed's
    sets were never driven on. The match that leaves the least unexplained wins.
    """
    sets = [((s.get("compound") or "").upper(), s.get("lap_start") or 1, s.get("tyre_age_at_start") or 0, (s.get("lap_end") or 99) >= (s.get("lap_start") or 1))
            for s in stints]

    @cache
    def match(i: int, k: int) -> tuple[float, tuple]:
        """(cost, first lap of each set from the i-th on, None if never driven on), with stops from the k-th on."""
        if i == len(sets):
            return 14 * (len(stops) - k), ()  # stops without new tyres
        _, listed, _, ran = sets[i]
        cost, rest = match(i + 1, k)
        options = [(cost + 3 * ran, (listed if ran else None, *rest))]  # changed without a stop
        for j in range(k, len(stops)):
            cost, rest = match(i + 1, j + 1)
            laps_off = min(abs(listed - stops[j]), abs(listed - stops[j] - 1), 12)
            options.append((cost + 14 * (j - k) + laps_off + (not ran), (stops[j] + 1, *rest)))
        return min(options, key=lambda option: option[0])

    out: list[list] = []
    for (compound, _, age, _), lap in reversed(list(zip(sets, (1, *match(1, 0)[1])))):
        if lap and (not out or lap < out[0][1]):  # or replaced before it turned a wheel
            out.insert(0, [COMPOUNDS.get(compound, "?"), lap, age])
    return out


def places_at(details: dict, t: float) -> dict[int, int]:
    """{car: position} at a moment of an exported replay."""
    place = {car: i + 1 for i, car in enumerate(details["grid"])}
    for when, car, pos in details["moves"]:
        if when > t:
            break
        place[car] = pos
    return place


def place_among_running(details: dict, car: int, t: float) -> int:
    """A car's position with the retired ones left out: they can stay ahead in the timing for a lap or two."""
    places = places_at(details, t)
    return places[car] - sum(c["out"] is not None and c["out"] <= t and places.get(i, 99) < places[car] for i, c in enumerate(details["cars"]))


def lap_chart(details: dict) -> dict:
    """Running order at the end of every lap, {"total": laps, "positions": {code: [place or None, ...]}}.

    The same shape as openf1.lap_positions, but from the corrected lap clock,
    so a late timing message doesn't drop anyone to last for a lap.
    """
    laps = details["laps"]
    total = max(len(v) for v in laps.values()) - 1
    places: dict[str, list] = {code: [None] * total for code in laps}
    for n in range(1, total + 1):
        done = sorted((v[n], code) for code, v in laps.items() if len(v) > n and v[n] > v[n - 1])
        for place, (_, code) in enumerate(done):
            places[code][n - 1] = place + 1
    return {"total": total, "positions": places}


def race_moments(d: dict) -> dict[str, dict]:
    """{code: the moment of this race most worth watching for that driver, with a score}.

    A pass (better the further forward, the stronger the rival and the later in
    the race), three or more places gained on the first lap, or the win.
    """
    codes = [c["code"] for c in d["cars"]]
    finish = [int(c["finish"]) if c["finish"].isdigit() else 13 for c in d["cars"]]
    laps = max(len(v) for v in d["laps"].values()) - 1
    best: dict[str, dict] = {}

    def offer(car: int, score: float, **moment) -> None:
        if score > best.get(codes[car], {"score": 0})["score"]:
            best[codes[car]] = {"season": d["season"], "round": d["round"], "race": d["name"], **moment, "score": round(score, 1)}

    for t, a, b, _ in d["passes"]:
        crowd = sum(abs(t - other[0]) < 3 and other[1] == a for other in d["passes"]) - 1  # sweeping past several at once is usually their pit stops or trouble
        lap = sum(start <= t for start in d["laps"].get(codes[a], [0])[:-1])
        pos = place_among_running(d, a, t)
        offer(a, (13 - min(pos, 13)) * 2 + (13 - min(finish[b], 13)) * 0.5 + 4 * lap / laps - 6 * crowd,
              kind="pass", t=t, lap=lap, other=codes[b], pos=pos)
    grid = {car: i + 1 for i, car in enumerate(d["grid"])}
    for car, code in enumerate(codes):
        clock = d["laps"].get(code, [])
        if len(clock) > 2:
            after = places_at(d, clock[1] + 2).get(car, 99)
            if grid[car] - after >= 3:
                offer(car, min(grid[car] - after, 10) * 1.5 + (13 - min(after, 13)) * 0.8, kind="start", t=0, lap=1, gained=grid[car] - after, pos=after)
        if finish[car] == 1 and d["cars"][car]["finish"] == "1":
            offer(car, 31, kind="win", t=round(clock[-1] - 40, 1), lap=len(clock) - 1, pos=1)
    return best


def best_moments(races: list[dict], most: int = 8, of_a_kind: int = 4) -> dict[str, list[dict]]:
    """{code: up to `most` moments, best first}, one per race and no more than `of_a_kind` starts or wins."""
    found: dict[str, list[dict]] = {}
    for d in races:
        for code, moment in race_moments(d).items():
            found.setdefault(code, []).append(moment)
    out = {}
    for code, moments in found.items():
        kept, kinds = [], {}
        for m in sorted(moments, key=lambda m: -m["score"]):
            kinds[m["kind"]] = kinds.get(m["kind"], 0) + 1
            if len(kept) < most and (m["kind"] == "pass" or kinds[m["kind"]] <= of_a_kind):
                kept.append({k: v for k, v in m.items() if k != "score"})
        out[code] = kept
    return out
