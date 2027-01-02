"""Export race replays for the website: where every car was, all race long.

Writes two files per race under frontend/public/data/replay/{season}/:

  R{nn}.bin.gz   every car's position twice a second (format in utils/replay.py)
  R{nn}.json     cars, track shape, laps, running order, tyres, pit stops,
                 safety cars, on-track passes and weather

and, for all races together, index.json (which races have a replay) and
moments.json (each driver's best moments, with the second to jump to). Positions come from
OpenF1 (CC BY-NC-SA 4.0): ~65 MB per race, read and dropped, never saved. At
the free tier's 30 requests a minute one race takes about 45 seconds. Races
already exported are skipped, so an interrupted run can simply be restarted.

Usage:
    python scripts/export_replay.py                       # every finished race, both seasons
    python scripts/export_replay.py --season 2026 --rounds 9,10 --force
    python scripts/export_replay.py --details-only        # rebuild the JSON from saved positions
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from utils import openf1, positions, replay  # noqa: E402
from utils.positions import seconds  # noqa: E402
from utils.replay import HZ, PER_LAP  # noqa: E402

DATA_ROOT = PROJECT_ROOT / "frontend" / "public" / "data"
VERSION = 2  # of the file format


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))


class Race:
    """One race's timing feeds, on a clock that starts at lights out."""

    def __init__(self, season: int, rnd: int, data_root: Path, slow: float = 0.0):
        self.season, self.round = season, rnd
        self.slow = slow  # seconds the lap times run behind every other feed (2026 Austria; see positions.early_by)
        self.site = json.loads((data_root / str(season) / "races" / f"R{rnd:02d}.json").read_text())
        self.key = openf1.session_on(season, self.site["date"])
        if self.key is None:
            raise RuntimeError("no OpenF1 session for this race")
        number = {code: n for n, code in openf1.acronyms(self.key).items()}
        # Cars in finishing order. Drivers OpenF1 doesn't know never left the garage.
        self.cars = [r for r in self.site["result"] if r["code"] in number]
        self.numbers = [number[r["code"]] for r in self.cars]
        self.index = {n: i for i, n in enumerate(self.numbers)}
        self.laps = [l for l in openf1.get("laps", session_key=self.key) if l["driver_number"] in self.index]
        self.control = openf1.get("race_control", session_key=self.key)
        first = [l["date_start"] for l in self.laps if l["lap_number"] == 1 and l["date_start"]] or [
            r["date"] for r in self.control if r["category"] == "SessionStatus" and "STARTED" in r["message"]]
        if not first:
            raise RuntimeError("no start time")
        self.t0 = datetime.fromisoformat(min(first)) - timedelta(seconds=slow)
        chequered = min([t for r in self.control if r.get("flag") == "CHEQUERED" and (t := seconds(r["date"], self.t0)) > 1200], default=np.inf)
        self.sectors: dict[int, dict[int, tuple]] = {}
        self.lap_starts = {n: v for n in self.numbers if (v := self._lap_starts(n, chequered))}
        # [(enters, leaves, lap, seconds stopped)]. OpenF1's `date` is when the car leaves the pit lane (checked against speeds).
        self.stops: dict[int, list[tuple]] = defaultdict(list)
        for p in sorted(openf1.get("pit", session_key=self.key), key=lambda p: p["date"]):
            leaves = seconds(p["date"], self.t0)
            if p["driver_number"] in self.index and leaves > 0:  # 2026 Mexico lists stops from an hour before the start
                enters = leaves - (p.get("lane_duration") or p.get("pit_duration") or 25)
                self.stops[p["driver_number"]].append((enters, leaves, self.lap_of_stop(p["driver_number"], enters, leaves), p.get("stop_duration")))
        ends = [v[-1] for v in self.lap_starts.values()]
        self.flag = min(chequered, max(ends))
        self.end = min(self.flag + 170, max(e for e in ends if e < self.flag + 200) + replay.RUN_OUT / 2)
        self.green = self._racing_begins()

    def lap_time(self, iso: str) -> float:
        """When a lap started, in seconds from lights out."""
        return seconds(iso, self.t0) - self.slow

    def _lap_starts(self, n: int, chequered: float) -> list[float]:
        """[start of lap 1, start of lap 2, ..., end of the last lap] in seconds, NaN where nothing tells.

        Laps are taken in time order, because a restarted race (2026 Monaco) can begin its lap numbers again.
        """
        mine = [l for l in self.laps if l["driver_number"] == n]
        rows = sorted((l for l in mine if l["date_start"]), key=lambda l: l["date_start"])
        if rows and not rows[-1]["lap_duration"] and self.lap_time(rows[-1]["date_start"]) > chequered - 5:
            rows.pop()  # the slowing-down lap, not a race lap
        if not rows:
            return []
        listed, dated = {l["lap_number"] for l in mine}, {l["lap_number"] for l in rows}

        def linked(lap: int) -> bool:
            """Whether every lap from this one up to the next dated one is there. If not, its number may be wrong:
            when OpenF1 lost the first 25 laps of 2025 Miami, it filed the 25th as lap one."""
            while lap in listed and lap not in dated:
                lap += 1
            return lap in dated

        undated = {l["lap_number"]: l.get("lap_duration") for l in mine if not l["date_start"] and linked(l["lap_number"])}
        starts, lengths, sectors, expected = [], [], {}, 1
        for l in rows:
            for lap in range(expected, l["lap_number"]) if l["lap_number"] - expected < 60 else ():  # laps the feed left out
                lengths.append(undated.get(lap))
                starts.append(np.nan if starts else 0.0)
            if l.get("duration_sector_1") and l.get("duration_sector_2"):
                sectors[len(starts)] = (l["duration_sector_1"], l["duration_sector_2"])
            start = self.lap_time(l["date_start"])
            starts.append(start if starts or start < 60 else 0.0)  # lap one starts at lights out, whatever a restart says
            lengths.append(l["lap_duration"])
            expected = l["lap_number"] + 1
        self.sectors[n] = sectors
        settled = positions.settle_lap_starts(starts + [np.nan], lengths)
        for k in range(1, len(settled) - 2):  # the last lap may never have been finished
            if settled[k + 1] - settled[k] < 40:  # two laps run together: when the first one ended, the positions will show (2026 Netherlands, Lindblad)
                settled[k] = np.nan
        return settled[:-1] + [settled[-2] if np.isnan(settled[-1]) else settled[-1]]

    def lap_clock(self, n: int) -> list[float]:
        """When each of a car's laps began, plus when the last one ended if it finished it."""
        v = self.lap_starts.get(n, [0.0])
        return v[:-1] if len(v) > 1 and v[-1] <= v[-2] else v

    def _racing_begins(self) -> float:
        """0 for a normal race. Later when it began behind the safety car (2025 Belgium, 2026 Malaysia): the leader's
        next lap after race control says how the field will be released."""
        leader = max(self.lap_starts.values(), key=len)
        for r in sorted(self.control, key=lambda r: r["date"]):
            t, text = seconds(r["date"], self.t0), (r.get("message") or "").upper()
            if t > 0 and (r.get("flag") == "RED" or "ABORTED" in text or "SUSPENDED" in text):
                return 0.0  # any later start is the restart
            if t > 0 and ("ROLLING START" in text or "STANDING START" in text):
                return next((s for s in leader if s > t), 0.0)
        return 0.0

    def lap_of_stop(self, n: int, enters: float, leaves: float) -> int:
        """Which lap a pit stop ended. The feed's own number can be far off (2026 Australia), so the lap clock decides."""
        v = self.lap_starts.get(n, [0.0])
        line = [k for k, t in enumerate(v) if k and enters - 8 < t < leaves + 8]
        return line[0] if line else max(1, sum(t <= enters for t in v[:-1]))

    def iso(self, t: float) -> str:
        return (self.t0 + timedelta(seconds=t)).strftime("%Y-%m-%dT%H:%M:%S")

    def red_flags(self) -> list[list]:
        leader = max(self.lap_starts.values(), key=len)
        return [c for c in replay.caution_periods(self.control, self.t0, self.flag, leader) if c[2] == "RED"]


def fetch_positions(race: Race) -> dict[int, np.ndarray]:
    """Every car's raw samples. Three requests in flight; the client keeps them 2 s apart."""
    window = {"date>": race.iso(-replay.LEAD_IN - 5), "date<": race.iso(race.end + 5)}

    def one(n: int) -> np.ndarray:
        return positions.clean_samples(openf1.get_uncached("location", {"session_key": race.key, "driver_number": n, **window}), race.t0)

    with ThreadPoolExecutor(3) as pool:
        return dict(zip(race.numbers, pool.map(one, race.numbers)))


def saved_circuit(d: dict, steps: np.ndarray) -> positions.Circuit:
    """The circuit of an exported replay, with the lap rhythm measured from its fastest laps."""
    laps = [(b - a, i, a, b) for i, c in enumerate(d["cars"]) for v in [d["laps"].get(c["code"], [])] for a, b in zip(v[1:-1], v[2:]) if b - a > 40]
    at = lambda t: round((t + d["leadIn"]) * d["hz"])  # noqa: E731
    fast = [steps[i, at(a):at(b) + 1] / PER_LAP for length, i, a, b in sorted(laps)[:40] if length < min(laps)[0] * 1.03]
    t, pit = d["track"], d["track"]["pitLane"]
    road = lambda r, loop: positions.Road(np.stack([r["x"], r["y"], r["z"]], axis=1), loop)  # noqa: E731
    lane = positions.Lane(road(pit, False), pit["start"], pit["end"], pit["timed"]) if pit else None
    return positions.Circuit(road(t, True), positions.rhythm(fast), t["timing"], t["sectors"], t["grid"], lane)


def other_season(race: Race, data_root: Path) -> positions.Circuit | None:
    """The same circuit as traced in another season, for whatever this race's own feed can't show."""
    for path in sorted((data_root / "replay").glob("20*/R*.json"), reverse=True):
        d = json.loads(path.read_text())
        if d["version"] == VERSION and d["circuitId"] == race.site["circuitId"] and d["season"] != race.season:
            return saved_circuit(d, replay.unpack(path.with_suffix(".bin.gz").read_bytes(), len(d["cars"]), d["samples"]))
    return None


def track_payload(c: positions.Circuit) -> dict:
    """The track and the pit lane, each a row of points in metres. Places on them are shares of a lap."""
    def road(r: positions.Road) -> dict:
        return {"length": round(r.length, 1), **{axis: np.round(r.points[:, k], 1).tolist() for k, axis in enumerate("xyz")}}

    pit = c.lane and {"start": round(c.lane.start, 5), "end": round(c.lane.end, 5), "timed": [round(x, 5) for x in c.lane.timed], **road(c.lane.road)}
    return {"timing": round(c.timing, 5), "sectors": [round(x, 5) for x in c.sectors], "grid": round(c.grid, 5), **road(c.track), "pitLane": pit}


def running_order(race: Race) -> tuple[list[int], list[list]]:
    """(order at lights out, [[t, car, position], ...]) from OpenF1's position feed."""
    current: dict[int, int] = {}
    moves = []
    for p in sorted(openf1.get("position", session_key=race.key), key=lambda p: p["date"]):
        n, t = p["driver_number"], seconds(p["date"], race.t0)
        if n not in race.index:
            continue
        if t <= 0:
            current[n] = p["position"]
        elif t <= race.end:
            moves.append([round(t, 1), race.index[n], p["position"]])
    grid = [race.index[n] for n, _ in sorted(current.items(), key=lambda kv: kv[1])]
    return grid + [i for i in range(len(race.cars)) if i not in grid], moves


def build_details(race: Race, steps: np.ndarray, saved: dict) -> dict:
    """The replay's JSON: everything around the positions."""
    grid, moves = running_order(race)
    pits = sorted([round(enters, 1), round(leaves, 1), race.index[n], lap, stopped] for n, stops in race.stops.items() for enters, leaves, lap, stopped in stops)
    in_pits = defaultdict(list)
    for enters, leaves, car, _, _ in pits:
        in_pits[car].append((enters - 8, leaves + 8))
    leader = max(race.lap_starts.values(), key=len)
    cautions = ([[0.0, round(race.green, 1), "SC"]] if race.green else []) + replay.caution_periods(race.control, race.t0, race.flag, leader)

    def apart(a: int, b: int, t: float) -> float | None:
        cars, k = [race.index[a], race.index[b]], int(round((t + replay.LEAD_IN) * HZ))
        if not 0 <= k < steps.shape[1] or any(out is not None and t > out - 5 for out in (saved["out"][car] for car in cars)):
            return None
        return abs(positions.around_zero((steps[cars[0], k] - steps[cars[1], k]) / PER_LAP)) * saved["track"]["length"]

    def busy(n: int, t: float) -> bool:
        return any(a <= t <= b for a, b in in_pits[race.index.get(n, -1)])

    def held(a: int, b: int, t: float) -> bool:
        later = replay.places_at({"grid": grid, "moves": moves}, t + 6)
        return later.get(race.index[a], 99) < later.get(race.index[b], 99)

    passes = [[t, race.index[a], race.index[b], pos] for t, a, b, pos in replay.on_track_passes(
        [o for o in openf1.get("overtakes", session_key=race.key) if o["overtaking_driver_number"] in race.index and o["overtaken_driver_number"] in race.index],
        race.t0, apart, busy, cautions, held) if t <= race.flag]

    stints = defaultdict(list)
    for s in sorted(openf1.get("stints", session_key=race.key), key=lambda s: s["stint_number"]):
        stints[s["driver_number"]].append(s)
    tyres = {race.cars[race.index[n]]["code"]: replay.tyre_stints(stints[n], [lap for _, leaves, lap, _ in race.stops.get(n, []) if leaves < race.flag])
             for n in race.numbers if stints[n]}
    weather, last = [], None
    for w in openf1.get("weather", session_key=race.key):
        t = seconds(w["date"], race.t0)
        if -60 <= t <= race.end and (last is None or t - last >= 300 or bool(w["rainfall"]) != bool(weather[-1][3])):
            weather.append([round(t), w["air_temperature"], w["track_temperature"], 1 if w["rainfall"] else 0])
            last = t
    timed = [l for l in race.laps if l.get("lap_duration") and l.get("date_start")]
    best = min(timed, key=lambda l: l["lap_duration"])
    return {
        "version": VERSION, "season": race.season, "round": race.round, "name": race.site["name"], "circuitId": race.site["circuitId"], "date": race.site["date"],
        "lightsOut": race.t0.isoformat(), "hz": HZ, "perLap": PER_LAP, "leadIn": replay.LEAD_IN,
        "samples": int(steps.shape[1]), "green": round(race.green, 1), "flag": round(race.flag, 1), "end": round(race.end, 1),
        "filled": saved["filled"], "lapsRestored": saved["lapsRestored"], "feedDelay": saved["feedDelay"], "slowClock": round(race.slow, 2),
        "cars": [{"code": c["code"], "number": str(n), "name": c["name"], "team": c["team"], "color": c["color"],
                  "finish": c["finish"], "out": out, "pitLaps": pitted,
                  **({"pitStart": True} if c["grid"] is None else {})}  # it can be decided too late for the feed, whose order at lights out still has them on the grid
                 for c, n, out, pitted in zip(race.cars, race.numbers, saved["out"], saved["pitLaps"])],
        "track": saved["track"],
        "laps": {race.cars[race.index[n]]["code"]: [round(t, 2) for t in v] for n, v in race.lap_starts.items()},
        "grid": grid, "moves": moves, "tyres": tyres, "pits": pits, "cautions": cautions, "passes": passes,
        "fastest": [race.index[best["driver_number"]], best["lap_number"], best["lap_duration"]],
        "weather": weather, "gaps": saved["gaps"],
        "source": "OpenF1 (openf1.org), CC BY-NC-SA 4.0",
    }


def check(race: Race, details: dict) -> str:
    """How the replay's final order compares with the official classification."""
    final = replay.places_at(details, details["end"])
    seen = [race.cars[i]["code"] for i, _ in sorted(final.items(), key=lambda kv: kv[1])]
    official = [c["code"] for c in race.cars if c["finish"].isdigit()]
    seen = [c for c in seen if c in official]
    moved = [f"{c} {seen.index(c) + 1}->{official.index(c) + 1}" for c in official if c in seen and seen.index(c) != official.index(c)]
    holes = sum(b - a for g in details["gaps"].values() for a, b in g)
    return f"flag order {'matches' if not moved else 'differs: ' + ', '.join(moved[:6])} | {len(details['passes'])} passes | {len(details['cautions'])} cautions | {holes:.0f}s of gaps"


def export_race(season: int, rnd: int, data_root: Path, force: bool, details_only: bool) -> str:
    folder = data_root / "replay" / str(season)
    bin_path, json_path = folder / f"R{rnd:02d}.bin.gz", folder / f"R{rnd:02d}.json"
    old = json.loads(json_path.read_text()) if bin_path.exists() and json_path.exists() else {}
    current = old.get("version") == VERSION
    if current and not force and not details_only:
        return "already exported"
    if details_only and not current:
        return "nothing saved in this format; run without --details-only"
    race = Race(season, rnd, data_root, old["slowClock"] if details_only else 0.0)
    if details_only:
        if [c["code"] for c in race.cars] != [c["code"] for c in old["cars"]]:
            return "the result has changed since the positions were saved; run with --force"
        steps = replay.unpack(bin_path.read_bytes(), len(old["cars"]), old["samples"])
        saved = {**{k: old[k] for k in ("gaps", "track", "filled", "lapsRestored", "feedDelay")}, "out": [c["out"] for c in old["cars"]], "pitLaps": [c["pitLaps"] for c in old["cars"]]}
        # Laps and stops as they were settled with the positions, not as the messages have them.
        race.lap_starts = {race.numbers[i]: old["laps"][c["code"]] for i, c in enumerate(old["cars"]) if c["code"] in old["laps"]}
        race.stops = defaultdict(list)
        for enters, leaves, car, lap, stopped in old["pits"]:
            race.stops[race.numbers[car]].append((enters, leaves, lap, stopped))
    else:
        raw = fetch_positions(race)
        if slow := positions.early_by(raw):
            race, raw = Race(season, rnd, data_root, slow), {n: a + [slow, 0, 0, 0] for n, a in raw.items()}
        laps, circuit, saved = positions.build(race, raw, running_order(race)[0], replay.LEAD_IN, lambda: other_season(race, data_root))
        steps, saved["track"] = replay.to_steps(laps, positions.FINE_HZ // HZ), track_payload(circuit)
    details = build_details(race, steps, saved)
    summary(details)  # it fails without laps of the first two, and then no index could be made
    write_json(json_path, details)
    if not details_only:
        bin_path.write_bytes(replay.pack(steps))
    race.site["laps"] = replay.lap_chart(details)  # the race page's chart, without the feed's late laps
    write_json(data_root / str(season) / "races" / json_path.name, race.site)
    return f"{bin_path.stat().st_size // 1024} KB + {json_path.stat().st_size // 1024} KB | {check(race, details)}"


def summary(d: dict) -> dict:
    """What a race was like, in one line of the index, so that the site can help someone choose what to watch."""
    finish = {c["finish"]: c["code"] for c in d["cars"]}
    first, second = (d["laps"][finish[place]][-1] for place in "12")
    return {"season": d["season"], "round": d["round"], "name": d["name"], "circuitId": d["circuitId"], "date": d["date"],
            "laps": max(len(v) for v in d["laps"].values()) - 1, "minutes": round(d["flag"] / 60), "passes": len(d["passes"]),
            "margin": round(second - first, 1), "cautions": [kind for _, _, kind in d["cautions"]],
            "wet": sum(any(tyre in "IW" for tyre, _, _ in sets) for sets in d["tyres"].values()) > len(d["cars"]) / 2,
            "podium": [finish[place] for place in "123"], "filled": d["filled"]}


def write_index(data_root: Path) -> None:
    """index.json (what can be watched) and moments.json (what's worth watching), so pages needn't open every race."""
    races = [json.loads(path.read_text()) for path in sorted((data_root / "replay").glob("20*/R*.json"))]
    write_json(data_root / "replay" / "index.json", {"races": [summary(d) for d in races]})
    write_json(data_root / "replay" / "moments.json", replay.best_moments(races))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", type=int, action="append", help="repeatable; default: every exported season")
    parser.add_argument("--rounds", type=lambda s: [int(x) for x in s.split(",") if x.strip()])
    parser.add_argument("--force", action="store_true", help="download again even if exported")
    parser.add_argument("--details-only", action="store_true", help="rebuild the JSON from saved positions")
    parser.add_argument("--data", type=Path, default=DATA_ROOT)
    args = parser.parse_args()
    seasons = args.season or sorted(int(p.parent.name) for p in args.data.glob("20*/season.json"))  # oldest first: later ones can borrow its tracks
    failed = []
    for season in seasons:
        finished = [r["round"] for r in json.loads((args.data / str(season) / "season.json").read_text())["races"] if r["status"] == "completed"]
        for rnd in args.rounds or finished:
            began = time.time()
            try:
                print(f"{season} R{rnd:02d}  {export_race(season, rnd, args.data, args.force, args.details_only)}  ({time.time() - began:.0f}s)", flush=True)
            except Exception as exc:  # keep going: one bad race shouldn't lose the rest
                failed.append((season, rnd))
                print(f"{season} R{rnd:02d}  FAILED: {type(exc).__name__}: {str(exc)[:160]}", flush=True)
    write_index(args.data)
    print("done" + (f"; failed: {failed}" if failed else ""))
    sys.exit(1 if failed else 0)
