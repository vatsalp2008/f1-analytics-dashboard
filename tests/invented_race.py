"""An invented race for the replay tests, where the truth is known exactly.

It answers like utils.openf1 does, so the real exporter can run on it, and its
feeds can be broken in every way OpenF1's have been. Times are seconds from
lights out, distances metres, progress laps.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np

from utils.positions import SLOT, Road

T0 = datetime(2026, 7, 5, 14, 0, tzinfo=timezone.utc)
POLE = -0.004                    # of a lap: the front of the grid, behind the timing line
SECTORS = (0.3, 0.7)             # where sectors one and two end
LANE = (-0.05, 0.06)             # where the feed moves cars across to the pit lane, and back
LIMIT = (-0.04, 0.05)            # where the pit lane's speed limit begins and ends, which is where stops are timed
BOX, STOPPED = 0.005, 2.5        # where cars stop, and for how long


def at(t: float) -> str:
    return (T0 + timedelta(seconds=float(t))).isoformat()


def beside(road: Road, shares: np.ndarray, metres: float) -> np.ndarray:
    """Points this far to the left of a road."""
    here, on = road.at(shares), road.at(shares + 1e-3)
    way = (on - here)[:, :2] / np.hypot(*(on - here)[:, :2].T)[:, None]
    return here + metres * np.column_stack([-way[:, 1], way[:, 0], np.zeros(len(way))])


_a = np.linspace(0, 2 * np.pi, 600, endpoint=False)
TRACK = Road.through(np.stack([900 * np.cos(_a), 450 * np.sin(_a) + 120 * np.sin(2 * _a), 10 * np.sin(_a)], axis=1))  # 4.4 km
PITS = Road.through(beside(TRACK, np.linspace(*LANE, 90), 12.0), loop=False)  # the feed's line for cars in the pit lane


class Drive:
    """One car's race, worked out exactly. `stops` are the laps it ends in the pit lane, `breaks_down` where it parks for good."""

    def __init__(self, slot: float, pace: float, laps: int, stops: list[int], breaks_down: float | None = None):
        self.stops, self.breaks_down, metres = stops, breaks_down, TRACK.length
        x = np.arange(slot, breaks_down or laps + 0.9, 1e-4)
        v = pace * (52 + 26 * np.cos(6 * np.pi * x)) * np.where(x > laps, 0.7, 1)  # three straights and three slow corners a lap
        if breaks_down:
            v = np.minimum(v, np.sqrt(2 * 8 * (breaks_down - x) * metres))
        v = np.minimum(v, np.sqrt(2 * 11.2 * (x - slot) * metres))  # the getaway
        for lap in stops:
            outside = np.maximum(np.maximum(lap + LIMIT[0] - x, x - lap - LIMIT[1]), 0) * metres
            v = np.minimum(v, np.sqrt(22 ** 2 + 2 * 15 * outside))
            v = np.minimum(v, np.sqrt(2 * 8 * np.abs(x - lap - BOX) * metres))
        v = np.maximum(v, 0.5)
        t = 0.5 + np.concatenate([[0], np.cumsum(np.diff(x) * metres * 2 / (v[1:] + v[:-1]))])  # half a second to react
        for lap in stops:
            t[x > lap + BOX] += STOPPED
        self._x, self._t = x, t

    def laps(self, t) -> np.ndarray:
        return np.interp(t, self._t, self._x)

    def when(self, laps) -> np.ndarray:
        return np.interp(laps, self._x, self._t)

    def place(self, t) -> np.ndarray:
        """[n, 3] where the feed puts the car: on the track's line or the pit lane's, halfway between as it moves across."""
        x = self.laps(t)
        lap = np.round(x)
        part, out = (x - lap - LANE[0]) / (LANE[1] - LANE[0]), TRACK.at(x)
        inside = (part >= 0) & (part <= 1) & np.isin(lap, self.stops)
        crossing = inside & ((part < 0.02) | (part > 0.98))
        out[inside] = np.where(crossing[inside, None], (PITS.at(part[inside]) + out[inside]) / 2, PITS.at(part[inside]))
        return out


# ─── ways a feed breaks: each takes and returns [n, 4] samples of time, x, y, z ───────────────────

def lose(a: np.ndarray, start: float, end: float) -> np.ndarray:
    return a[(a[:, 0] < start) | (a[:, 0] >= end)]


def freeze(a: np.ndarray, start: float, end: float) -> np.ndarray:
    """The same position again and again."""
    stuck = (a[:, 0] >= start) & (a[:, 0] < end)
    return np.column_stack([a[:, 0], np.where(stuck[:, None], a[np.argmax(stuck), 1:], a[:, 1:])])


def lag(a: np.ndarray, start: float, end: float, by: float) -> np.ndarray:
    """Positions `by` seconds old, until the feed catches up in one jump."""
    behind = (a[:, 0] >= start) & (a[:, 0] < end)
    old = np.stack([np.interp(a[:, 0] - by, a[:, 0], a[:, k]) for k in (1, 2, 3)], axis=1)
    return np.column_stack([a[:, 0], np.where(behind[:, None], old, a[:, 1:])])


class InventedRace:
    """Ten cars over fourteen laps, answering like utils.openf1. Edit `rows` or set `broken` to spoil the feed.

    Everyone stops once, the seventh car passes the sixth on lap one and the last one breaks down on lap nine.
    """

    def __init__(self, season: int = 2026, cars: int = 10, laps: int = 14):
        self.season, self.total = season, laps
        self.numbers = list(range(1, cars + 1))
        self.codes = [chr(64 + n) * 3 for n in self.numbers]
        pace = [1 - 0.002 * i for i in range(cars)]
        pace[5], pace[6] = pace[6], pace[5]
        self.drives = {n: Drive(POLE - SLOT * i / TRACK.length, pace[i], laps, [5 + i % 4], 8.4 if n == cars else None) for i, n in enumerate(self.numbers)}
        self.broken = lambda n, samples: samples
        self.classified = sorted(self.numbers[:-1], key=lambda n: self.drives[n].when(laps)) + self.numbers[-1:]
        self.rows = {"laps": self._laps(), "pit": self._pit(), "race_control": self._control(), "stints": self._stints(),
                     "weather": [{"date": at(0), "air_temperature": 21.5, "track_temperature": 33.0, "rainfall": 0}]}
        self.rows["position"], self.rows["overtakes"] = self._order()

    # ── what utils.openf1 offers ──
    def session_on(self, year, day):
        return 1

    def acronyms(self, key):
        return dict(zip(self.numbers, self.codes))

    def get(self, endpoint, **_):
        return self.rows[endpoint]

    def get_uncached(self, endpoint, params):
        n = params["driver_number"]
        rng = np.random.default_rng(n)
        t = -15 + np.cumsum(rng.uniform(0.2, 0.32, 8000))
        t = t[t < self.flag() + 90]
        a = self.broken(n, np.column_stack([t, self.drives[n].place(t + rng.normal(0, 0.02, len(t)))]))
        return [{"date": at(s), "driver_number": n, **dict(zip("xyz", np.round(p * 10).astype(int).tolist()))} for s, *p in a.tolist() for p in [np.array(p)]]

    # ── timing messages ──
    def flag(self) -> float:
        return float(min(car.when(self.total) for car in self.drives.values() if not car.breaks_down))

    def _laps(self):
        rows, rng = [], np.random.default_rng(0)
        for n, car in self.drives.items():
            done = int(car.breaks_down or self.total)
            for lap in range(1, done + 1):
                began = 0.0 if lap == 1 else car.when(lap - 1)
                first, second, end = car.when(lap - 1 + np.array([*SECTORS, 1]))
                rows.append({"driver_number": n, "lap_number": lap, "date_start": at(began + (lap > 1) * rng.uniform(0, 0.15)), "lap_duration": round(end - began, 3),
                             "duration_sector_1": round(first - began, 3), "duration_sector_2": round(second - first, 3), "is_pit_out_lap": lap - 1 in car.stops})
            rows.append({"driver_number": n, "lap_number": done + 1, "date_start": at(car.when(done) + 0.1), "lap_duration": None,
                         "duration_sector_1": None, "duration_sector_2": None, "is_pit_out_lap": False})  # slowing down, or never finished
        return rows

    def _pit(self):
        rows = []
        for n, car in self.drives.items():
            for lap in car.stops:
                came, left = car.when(lap + np.array(LIMIT))
                rows.append({"driver_number": n, "date": at(left), "lane_duration": round(left - came, 1), "stop_duration": STOPPED, "lap_number": lap})
        return rows

    def _control(self):
        return [{"date": at(0), "category": "SessionStatus", "message": "SESSION STARTED", "flag": None},
                {"date": at(self.flag()), "category": "Flag", "message": "CHEQUERED FLAG", "flag": "CHEQUERED"}]

    def _stints(self):
        """As OpenF1 has them: a new set's first lap can be one too early."""
        return [row for n, car in self.drives.items() for row in (
            {"driver_number": n, "stint_number": 1, "lap_start": 1, "compound": "MEDIUM", "tyre_age_at_start": 0},
            {"driver_number": n, "stint_number": 2, "lap_start": car.stops[0], "compound": "HARD", "tyre_age_at_start": 3})]

    def _order(self):
        """Every change of order, and who was involved."""
        rows, passes = [{"date": at(-600), "driver_number": n, "position": i + 1} for i, n in enumerate(self.numbers)], []
        before = list(self.numbers)
        for t in np.arange(1, self.flag(), 1.0):
            now = sorted(self.numbers, key=lambda n: -self.drives[n].laps(t))
            for place, n in enumerate(now):
                if before.index(n) != place:
                    rows.append({"date": at(t), "driver_number": n, "position": place + 1})
                for m in now[place + 1:]:
                    if before.index(m) < before.index(n):
                        passes.append({"date": at(t), "overtaking_driver_number": n, "overtaken_driver_number": m, "position": place + 1})
            before = now
        return rows, passes

    def write_site_data(self, folder: Path) -> None:
        """The race file and season list that the exporter reads."""
        result = [{"code": self.codes[n - 1], "name": f"Driver {n}", "team": "Test", "color": "#123456", "grid": self.numbers.index(n) + 1,
                   "finish": "DNF" if self.drives[n].breaks_down else str(i + 1)} for i, n in enumerate(self.classified)]
        race = {"season": self.season, "round": 1, "name": "Invented Grand Prix", "circuitId": "nowhere", "date": f"{self.season}-07-05", "status": "completed", "result": result}
        path = folder / str(self.season) / "races" / "R01.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(race))
        (folder / str(self.season) / "season.json").write_text(json.dumps({"races": [{"round": 1, "status": "completed"}]}))
