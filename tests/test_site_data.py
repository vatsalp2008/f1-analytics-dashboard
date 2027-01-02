"""Checks on the published data itself: every finished race can be replayed, and the points add up.

These read frontend/public/data, so they also guard each race weekend's automatic update.
"""
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scripts.export_replay import VERSION  # noqa: E402
from utils import replay  # noqa: E402
from utils.positions import Road  # noqa: E402

DATA = ROOT / "frontend" / "public" / "data"
SEASONS = sorted(int(p.parent.name) for p in DATA.glob("20*/season.json"))
RACES = [(s, int(p.stem[1:])) for s in SEASONS for p in sorted((DATA / str(s) / "races").glob("R*.json"))
         if json.loads(p.read_text())["status"] == "completed"]
REPLAYS = [(s, r) for s, r in RACES if (DATA / "replay" / str(s) / f"R{r:02d}.json").exists()]


def read(*parts):
    return json.loads(DATA.joinpath(*parts).read_text())


def table_of(season: int) -> dict:
    """The official standings. A new season has none before its first race, or for a while after it."""
    if season == SEASONS[-1] and sum(s == season for s, _ in RACES) < 2 and not (DATA / str(season) / "standings.json").exists():
        pytest.skip(f"{season} has no table yet")
    return read(str(season), "standings.json")


def test_every_finished_race_has_a_replay_and_is_listed():
    assert [r for r in RACES if r not in REPLAYS and r[0] < 2027] == [], "from 2027 on, a result can be published before its replay"
    listed = read("replay", "index.json")["races"]
    assert [(r["season"], r["round"]) for r in listed] == REPLAYS
    circuits = read("circuits.json")
    for line in listed:
        race = read(str(line["season"]), "races", f"R{line['round']:02d}.json")
        assert line["podium"] == [r["code"] for r in race["result"][:3]], line["name"]
        assert 0 < line["margin"] < 120 and line["circuitId"] in circuits, line["name"]


def replayed(season: int, rnd: int) -> tuple[dict, np.ndarray, np.ndarray]:
    """(the replay's details, sample times, [cars, samples] laps driven)"""
    d = read("replay", str(season), f"R{rnd:02d}.json")
    packed = (DATA / "replay" / str(season) / f"R{rnd:02d}.bin.gz").read_bytes()
    return d, np.arange(d["samples"]) / d["hz"] - d["leadIn"], replay.unpack(packed, len(d["cars"]), d["samples"]) / d["perLap"]


@pytest.mark.parametrize("season, rnd", REPLAYS)
def test_replay_matches_the_race(season, rnd):
    race, (d, times, laps) = read(str(season), "races", f"R{rnd:02d}.json"), replayed(season, rnd)
    assert d["version"] == VERSION
    assert {c["code"] for c in d["cars"]} <= {r["code"] for r in race["result"]}
    assert [c["code"] for c in d["cars"] if c["finish"].isdigit()] == [r["code"] for r in race["result"] if r["finish"].isdigit()]
    assert race["laps"] == replay.lap_chart(d)
    assert [c["code"] for c in d["cars"] if c.get("pitStart")] == [r["code"] for r in race["result"] if r["grid"] is None]

    # Every car crosses the line when the timing says it did, and has driven as many laps as it was given.
    lap_time, off, on_track = d["fastest"][2], [], []
    for i, car in enumerate(d["cars"]):
        clock = d["laps"].get(car["code"], [0.0])
        done = len(clock) - 1 if clock[-1] > clock[-2:][0] else len(clock) - 2  # the last lap can be unfinished
        stops = [p for p in d["pits"] if p[2] == i]
        for lap in range(1, done + 1):
            off.append(abs(np.interp(clock[lap], times, laps[i]) - lap - d["track"]["timing"]) * lap_time)  # seconds
            if not any(enters - 8 < clock[lap] < leaves + 8 for enters, leaves, *_ in stops):  # the pit lane has its own line
                on_track.append(off[-1])
        if car["finish"].isdigit():
            assert np.interp(clock[done], times, laps[i]) == pytest.approx(done + d["track"]["timing"], abs=0.02), car["code"]
    assert np.percentile(on_track, 95) < 1 and max(off) < 10


@pytest.mark.parametrize("season, rnd", REPLAYS)
def test_cars_in_a_replay_drive_like_cars(season, rnd):
    d, times, laps = replayed(season, rnd)
    speed = np.diff(laps, axis=1) * d["track"]["length"] * d["hz"]  # m/s
    assert speed.min() >= 0 and speed.max() < 125
    gained = np.diff(speed, axis=1)  # in half a second
    assert gained.max() < 22 and gained.min() > -30


@pytest.mark.parametrize("season, rnd", REPLAYS)
def test_stops_in_a_replay_happen_in_the_pit_lane(season, rnd):
    d = read("replay", str(season), f"R{rnd:02d}.json")
    pit, track = d["track"]["pitLane"], d["track"]
    ends = np.array([[pit[axis][k] for axis in "xy"] for k in (0, -1)])
    assert Road(np.stack([track[axis] for axis in "xyz"], axis=1)).find(ends)[1].max() < 6, "the pit lane leads off the track and back"
    assert pit["start"] < pit["timed"][0] < pit["timed"][1] < pit["end"]
    in_lane = [lap in d["cars"][car]["pitLaps"] for _, _, car, lap, _ in d["pits"]]
    assert np.mean(in_lane) > 0.9
    for car, sets in d["tyres"].items():
        assert [first for _, first, _ in sets] == sorted({first for _, first, _ in sets}), f"{car} changes tyres twice in a lap"


@pytest.mark.parametrize("season,rnd", RACES)
def test_everyone_has_a_slot_of_their_own_on_the_grid(season, rnd):
    race = read(str(season), "races", f"R{rnd:02d}.json")
    for rows in (race["result"], race.get("sprint", [])):
        slots = [r["grid"] for r in rows if r["grid"] is not None]  # those without one started from the pit lane
        assert len(set(slots)) == len(slots) and all(1 <= s <= len(rows) for s in slots)


@pytest.mark.parametrize("season", SEASONS)
def test_results_add_up_to_the_official_standings(season):
    drivers, teams, table = Counter(), Counter(), table_of(season)
    for path in (DATA / str(season) / "races").glob("R*.json"):
        race = json.loads(path.read_text())
        if race["round"] > table["round"]:
            continue  # a result, or a Saturday's sprint, can be out before the table is
        for row in race["result"] + race.get("sprint", []):
            drivers[row["code"]] += row["points"]
            teams[row["team"]] += row["points"]
    assert {d["code"]: d["points"] for d in table["drivers"]} == {d["code"]: drivers[d["code"]] for d in table["drivers"]}
    assert {t["team"]: t["points"] for t in table["teams"]} == {t["team"]: teams[t["team"]] for t in table["teams"]}


@pytest.mark.parametrize("season", SEASONS)
def test_season_file_adds_up_to_the_official_standings(season):
    """The title calculator counts from season.json alone."""
    data, table = read(str(season), "season.json"), table_of(season)
    points = Counter({code: sum(r["points"] for r in d["rounds"] if r["round"] <= table["round"]) for code, d in data["drivers"].items()})
    for rnd, sprint in data["sprints"].items():
        if int(rnd) <= table["round"]:
            points.update(dict(zip(sprint["order"], sprint["points"])))
    assert {code: n for code, n in points.items() if n} == {d["code"]: d["points"] for d in table["drivers"] if d["points"]}


@pytest.mark.parametrize("season", SEASONS)
def test_everyone_who_stopped_has_a_place_to_go_back_to(season):
    data = read(str(season), "season.json")
    starters = Counter(r["round"] for d in data["drivers"].values() for r in d["rounds"])
    for code, d in data["drivers"].items():
        for r in d["rounds"]:
            assert r["finish"].isdigit() != ("was" in r), f"{code} in round {r['round']}"
            assert 1 <= r.get("was", 1) <= starters[r["round"]], f"{code} in round {r['round']}"
    for rnd, sprint in data["sprints"].items():
        cars = len(sprint["order"]) + len(sprint["out"])
        assert len(set(sprint["order"]) | {o["code"] for o in sprint["out"]}) == cars >= 20, rnd
        assert all(1 <= o["was"] <= cars + 1 for o in sprint["out"]), rnd


def test_every_circuit_can_be_drawn():
    circuits = read("circuits.json")
    raced = {r["circuitId"] for season in SEASONS for r in read(str(season), "season.json")["races"]}
    coming = {e["circuitId"] for e in read("calendar.json")["events"]}
    assert raced | coming <= set(circuits)
    for circuit in circuits.values():
        assert circuit["d"].startswith("M") and circuit["name"] and circuit["short"] and circuit["country"]
        assert -90 < circuit["lat"] < 90 and -180 < circuit["lon"] < 180


@pytest.mark.parametrize("season, rnd", RACES)
def test_every_race_has_qualifying_stats(season, rnd):
    race = read(str(season), "races", f"R{rnd:02d}.json")
    quali = race["quali"]
    assert min(quali.values(), key=lambda q: q["pos"])["gap"] == 0
    if any(q["laps"] is not None for q in quali.values()):  # OpenF1 has nothing from Baku in 2025
        assert sum(q["sectors"] is not None for q in quali.values()) >= 15 and sum(q["speed"] is not None for q in quali.values()) >= 15
    for q in quali.values():
        if q["sectors"]:
            assert sum(q["sectors"]) == pytest.approx(next(t for t in reversed(q["q"]) if t), abs=0.06)
