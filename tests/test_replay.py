"""Offline tests for the race replay: packing, lap records, the race story, and the whole export on an invented race.

In the last part the exporter reads a feed that is broken the way OpenF1's has
been, and the replay it writes must still agree with what really happened.
"""
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from invented_race import LIMIT, SECTORS, T0, TRACK, InventedRace, at, freeze, lag, lose  # noqa: E402
from scripts import export_replay as ex  # noqa: E402
from utils import replay  # noqa: E402


# ─── packing ──────────────────────────────────────────────────────────────────

def test_positions_survive_packing():
    t = np.arange(0, 600, 1 / replay.HZ)
    laps = np.stack([(t + k) / 80 + 0.03 * np.sin(2 * np.pi * (t + k) / 80) for k in range(4)])
    steps = replay.to_steps(laps, 1)
    data = replay.pack(steps)
    assert np.array_equal(replay.unpack(data, 4, len(t)), steps)
    assert np.abs(steps / replay.PER_LAP - laps).max() <= 0.5 / replay.PER_LAP
    assert len(data) < steps.size * 0.8, "smooth driving should take less than a byte a sample"


def test_packing_refuses_a_jump_it_cannot_store():
    steps = np.zeros((1, 10), dtype=np.int64)
    steps[0, 5:] = 40_000
    with pytest.raises(ValueError):
        replay.pack(steps)


# ─── lap records ──────────────────────────────────────────────────────────────

def lap_starts(rows: list[dict], chequered: float = 5000.0, slow: float = 0.0) -> list[float]:
    """What the exporter makes of one driver's lap records."""
    race = ex.Race.__new__(ex.Race)
    race.t0, race.slow, race.sectors = T0 - timedelta(seconds=slow), slow, {}
    race.laps = [{"driver_number": 1, "duration_sector_1": None, "duration_sector_2": None, **r} for r in rows]
    return race._lap_starts(1, chequered)


def row(lap: int, start: float | None, length: float | None) -> dict:
    return {"lap_number": lap, "date_start": None if start is None else at(start), "lap_duration": length}


def test_a_misnumbered_lap_is_not_taken_for_lap_one():
    """OpenF1 lost the first laps of 2025 Miami and filed a later one, undated, as lap one."""
    v = lap_starts([row(1, None, 91.4), row(4, 300.0, 91.0), row(5, 391.0, 92.0)])
    assert v[0] == 0 and np.isnan(v[1:3]).all(), "nothing says how long lap one took"
    assert v[3:] == pytest.approx([300.0, 391.0, 483.0])
    joined = lap_starts([row(1, 0.0, 95.0), row(2, None, 91.0), row(3, 186.0, 90.0)])
    assert joined == pytest.approx([0.0, 95.0, 186.0, 276.0]), "an undated lap between dated ones is fine"


def test_two_laps_run_together_leave_the_line_between_them_unknown():
    """2026 Netherlands: after the red flag Lindblad's third lap was given the length of two, and his fourth began as it ended."""
    v = lap_starts([row(1, 0.0, 93.0), row(2, 93.0, 136.0), row(3, 229.0, 1945.0), row(4, 2174.0, None), row(5, 2174.1, 87.0), row(6, 2261.0, 90.0)])
    assert np.isnan(v[3]) and v[:3] + v[4:] == pytest.approx([0, 93, 229, 2174, 2261, 2351], abs=0.2)


def test_the_slowing_down_lap_is_not_a_race_lap():
    rows = [row(1, 0.0, 95.0), row(2, 95.0, 90.0)]
    assert lap_starts(rows + [row(3, 185.0, None)], chequered=186.0) == pytest.approx([0.0, 95.0, 185.0])


def test_a_slow_timing_clock_moves_the_start_but_not_the_laps():
    """In 2026 Austria lap times ran 1.8 s behind every other feed, so lights out was 1.8 s before "lap one"."""
    rows = [row(1, 0.0, 95.0), row(2, 95.0, 90.0)]
    assert lap_starts(rows, slow=1.8) == pytest.approx([0.0, 95.0, 185.0])


def test_a_race_that_starts_behind_the_safety_car_is_released_later():
    """2025 Belgium and 2026 Malaysia. A restart after a red flag is something else."""
    race = ex.Race.__new__(ex.Race)
    race.t0, race.lap_starts = T0, {1: [0.0, 180.0, 360.0, 540.0], 2: [0.0, 182.0]}
    said = lambda t, text, flag=None: {"date": at(t), "message": text, "flag": flag}  # noqa: E731
    race.control = [said(-60, "FORMATION LAP BEHIND THE SAFETY CAR"), said(400, "ROLLING START")]
    assert race._racing_begins() == 540.0
    race.control = [said(300, "RED FLAG", "RED"), said(400, "STANDING START")]
    assert race._racing_begins() == 0.0


def test_lap_chart_ranks_everyone_who_finished_the_lap():
    chart = replay.lap_chart({"laps": {"LEC": [0, 90, 180, 270], "NOR": [0, 89, 181, 271], "HAM": [0, 92, 92]}})
    assert chart == {"total": 3, "positions": {"LEC": [2, 1, 1], "NOR": [1, 2, 2], "HAM": [3, None, None]}}


# ─── the race story ───────────────────────────────────────────────────────────

def message(t, text, category="SafetyCar", flag=None):
    return {"date": at(t), "message": text, "category": category, "flag": flag}


def test_caution_periods():
    control = [
        message(100, "SAFETY CAR DEPLOYED"), message(300, "SAFETY CAR IN THIS LAP"),
        message(700, "VSC DEPLOYED"), message(760, "VSC ENDING"),
        message(1000, "RED FLAG", category="Flag", flag="RED"), message(1001, "SESSION SUSPENDED", category="SessionStatus"),
        message(1900, "SESSION RESUMED", category="SessionStatus"),
    ]
    periods = replay.caution_periods(control, T0, 5000, leader_laps=[0, 90, 200, 350, 440])
    assert periods == [[100, 350, "SC"], [700, 772, "VSC"], [1000, 1900, "RED"]]


def test_only_real_passes_count():
    order = {"held": True}
    where = {1: 0.0, 2: 30.0, 3: 900.0, 4: None}  # metres round the track, the last one out of the race
    change = lambda t, a, b: {"date": at(t), "overtaking_driver_number": a, "overtaken_driver_number": b, "position": 4}  # noqa: E731
    passes = lambda rows, busy=lambda n, t: False: replay.on_track_passes(  # noqa: E731
        rows, T0, lambda a, b, t: None if where[b] is None else abs(where[a] - where[b]), busy, [[500, 600, "SC"]], lambda a, b, t: order["held"])
    assert passes([change(300, 1, 2)]) == [[300, 1, 2, 4]]
    assert passes([change(300, 1, 3)]) == [], "nearly a kilometre apart: a pit stop or a retirement"
    assert passes([change(300, 1, 4)]) == [], "parked at the side of the track"
    assert passes([change(550, 1, 2)]) == [], "behind the safety car"
    assert passes([change(10, 1, 2)]) == [], "the first corners are a shuffle, not passes"
    assert passes([change(300, 1, 2)], busy=lambda n, t: n == 2) == [], "the other car was in the pits"
    order["held"] = False
    assert passes([change(300, 1, 2)]) == [], "taken straight back"


def tyres(stops: list[int], *stints: tuple) -> list[tuple]:
    """(compound, first lap) of each set, from OpenF1's (compound, first lap, last lap)."""
    rows = [{"compound": compound, "lap_start": first, "lap_end": last, "tyre_age_at_start": 0} for compound, first, last in stints]
    return [(compound, first) for compound, first, _ in replay.tyre_stints(rows, stops)]


def test_tyres_go_on_at_the_stop_whatever_lap_the_feed_says():
    assert tyres([12, 29], ("SOFT", 1, 12), ("HARD", 13, 29), ("MEDIUM", 30, 50)) == [("S", 1), ("H", 13), ("M", 30)]
    assert tyres([12, 29], ("SOFT", 1, 11), ("HARD", 12, 28), ("MEDIUM", 29, 50)) == [("S", 1), ("H", 13), ("M", 30)], "one lap early at Monaco"
    assert tyres([27], ("SOFT", 1, 49), ("HARD", 50, 57)) == [("S", 1), ("H", 28)], "far off in 2025 Miami, but one stop is one change"
    assert replay.tyre_stints([{"compound": None, "lap_start": None, "lap_end": None, "tyre_age_at_start": None}], []) == [["?", 1, 0]]


def test_not_every_stop_brings_new_tyres_and_not_every_change_needs_a_stop():
    assert tyres([12, 20, 29], ("SOFT", 1, 12), ("HARD", 13, 29), ("MEDIUM", 30, 50)) == [("S", 1), ("H", 13), ("M", 30)], "a penalty on lap 20"
    assert tyres([11, 32], ("INTERMEDIATE", 1, 1), ("MEDIUM", 2, 11), ("MEDIUM", 12, 44)) == [("I", 1), ("M", 2), ("M", 12)], "2025 Belgium"


def test_sets_nobody_drove_on_are_left_out():
    piastri = ("MEDIUM", 1, 1), ("INTERMEDIATE", 2, 2), ("HARD", 3, 2), ("HARD", 3, 9), ("MEDIUM", 10, 34), ("HARD", 35, 55)
    assert tyres([2, 9, 33, 45], *piastri) == [("M", 1), ("I", 2), ("H", 3), ("M", 10), ("H", 34)], "2026 Malaysia"
    bearman = ("INTERMEDIATE", 1, 1), ("INTERMEDIATE", 2, 2), ("INTERMEDIATE", 3, 2), ("INTERMEDIATE", 3, 3), ("INTERMEDIATE", 4, 3), ("MEDIUM", 4, 43), ("INTERMEDIATE", 44, 57)
    assert tyres([2, 3, 4, 39, 44], *bearman) == [("I", 1), ("I", 3), ("I", 4), ("I", 5), ("M", 40), ("I", 45)], "2025 Melbourne: on intermediates until lap 39"


def small_race(**changes):
    """Three cars over ten laps, with nothing happening."""
    d = {"season": 2026, "round": 1, "name": "Test Grand Prix", "grid": [0, 1, 2], "moves": [], "passes": [],
         "cars": [{"code": "LEC", "finish": "1", "out": None}, {"code": "NOR", "finish": "2", "out": None}, {"code": "HAM", "finish": "3", "out": None}],
         "laps": {c: [k * 80.0 for k in range(11)] for c in ("LEC", "NOR", "HAM")}}
    return {**d, **changes}


def test_a_late_pass_for_the_lead_beats_simply_winning():
    quiet, thriller = replay.race_moments(small_race()), replay.race_moments(small_race(passes=[[700.0, 0, 1, 1]]))
    assert quiet["LEC"]["kind"] == "win" and quiet["LEC"]["t"] == 760.0
    assert thriller["LEC"]["kind"] == "pass" and thriller["LEC"]["other"] == "NOR" and thriller["LEC"]["lap"] == 9


def test_a_great_start_is_a_moment_and_a_poor_one_is_not():
    cars = [{"code": f"D{i:02d}", "finish": str(i + 1), "out": None} for i in range(12)]
    race = small_race(cars=cars, grid=list(range(12)), laps={c["code"]: [0.0, 90.0, 180.0, 270.0] for c in cars},
                      moves=[[20.0, 9, 5], [21.0, 4, 10]])
    moments = replay.race_moments(race)
    assert moments["D09"] == {**moments["D09"], "kind": "start", "gained": 5, "pos": 5, "t": 0}
    assert "D04" not in moments


def test_a_pass_is_for_the_place_among_cars_still_running():
    race = small_race(passes=[[400.0, 2, 1, 2]], moves=[[400.0, 2, 2], [400.0, 1, 3]])
    assert replay.race_moments(race)["HAM"]["pos"] == 2
    race["cars"][0] = {"code": "LEC", "finish": "DNF", "out": 395.0}  # stopped just before, and still first in the timing
    assert replay.race_moments(race)["HAM"]["pos"] == 1


def test_best_moments_vary():
    wins = [small_race(round=r) for r in range(1, 9)]
    best = replay.best_moments(wins)["LEC"]
    assert len(best) == 4 and all(m["kind"] == "win" for m in best) and "score" not in best[0]
    assert len({m["round"] for m in best}) == 4, "one per race"


# ─── the whole export, on a race that is known exactly ────────────────────────

class Exported:
    """An exported race, read back and placed on the track the way the site does it, next to what really happened."""

    def __init__(self, folder: Path, race: InventedRace):
        path = folder / "replay" / str(race.season) / "R01.json"
        self.race, self.d = race, json.loads(path.read_text())
        steps = replay.unpack(path.with_suffix(".bin.gz").read_bytes(), len(self.d["cars"]), self.d["samples"])
        self.laps, self.circuit = steps / self.d["perLap"], ex.saved_circuit(self.d, steps)
        self.times = np.arange(self.d["samples"]) / self.d["hz"] - self.d["leadIn"]
        self.drives = [race.drives[int(c["number"])] for c in self.d["cars"]]

    def off(self, start: float = -10, end: float = 1420) -> np.ndarray:
        """Metres between where each car is shown and where it was, [cars, samples]."""
        during = (self.times >= start) & (self.times <= end)
        return np.stack([np.hypot(*(self.circuit.place(laps, car["pitLaps"]) - drive.place(self.times))[during, :2].T)
                         for laps, car, drive in zip(self.laps, self.d["cars"], self.drives)])

    def tells_the_truth(self, saw_it_park: bool = True) -> None:
        """The laps, stops, tyres, passes and retirement are what happened, and every car drives like a car."""
        d, race = self.d, self.race
        assert [c["code"] for c in d["cars"]] == [race.codes[n - 1] for n in race.classified]
        for i, (car, drive) in enumerate(zip(d["cars"], self.drives)):
            laps = int(drive.breaks_down or race.total)
            assert d["laps"][car["code"]][:laps + 1] == pytest.approx([0, *drive.when(np.arange(1, laps + 1))], abs=0.2)
            assert car["pitLaps"] == drive.stops
            (enters, leaves, lap), = [(p[0], p[1], p[3]) for p in d["pits"] if p[2] == i]
            assert lap == drive.stops[0] and [enters, leaves] == pytest.approx(drive.when(lap + np.array(LIMIT)), abs=0.3)
            assert d["tyres"][car["code"]] == [["M", 1, 0], ["H", lap + 1, 3]]
            if drive.breaks_down:  # with no positions, all that's known is that it never finished the lap
                assert (drive.when(drive.breaks_down) - 4 if saw_it_park else drive.when(laps)) < car["out"] < drive.when(drive.breaks_down) + 4
            else:
                assert car["out"] is None
        sixth, seventh = (next(i for i, c in enumerate(d["cars"]) if c["code"] == race.codes[n - 1]) for n in (6, 7))
        assert [p[1:] for p in d["passes"]] == [[seventh, sixth, 6]], "one real pass among all the changes of order"
        push = np.diff(self.laps, 2, axis=1) * self.circuit.length * d["hz"] ** 2
        assert push.max() < 16 and push.min() > -56 and np.diff(self.laps, axis=1).min() >= 0
        assert d["track"]["length"] == pytest.approx(TRACK.length, rel=0.002)
        assert np.subtract(d["track"]["sectors"], d["track"]["timing"]) == pytest.approx(SECTORS, abs=0.002)


def export(folder: Path, monkeypatch, spoil=None, borrow: bool = False) -> Exported:
    """Run the real exporter on the invented race, after `spoil(race)`. `borrow`: with a good export from the season before to fall back on."""
    for season in (2025, 2026) if borrow else (2026,):
        race = InventedRace(season)
        race.write_site_data(folder)
        if spoil and season == 2026:
            spoil(race)
        monkeypatch.setattr(ex, "openf1", race)
        ex.export_race(season, 1, folder, force=False, details_only=False)
    return Exported(folder, race)


def positions_of(cars: tuple, change):
    """Break the position feed of these cars, or of everyone."""
    def spoil(race: InventedRace) -> None:
        race.broken = lambda n, a: change(a) if n in cars or not cars else a
    return spoil


def later(row: dict, key: str, by: float) -> None:
    row[key] = (datetime.fromisoformat(row[key]) + timedelta(seconds=by)).isoformat()


def late_and_missing_stops(race: InventedRace) -> None:
    later(race.rows["pit"][2], "date", 270)
    race.rows["pit"].pop(4)


def late_lap(race: InventedRace) -> None:
    later(next(r for r in race.rows["laps"] if r["driver_number"] == 4 and r["lap_number"] == 6), "date_start", 11.7)


def lost_laps(race: InventedRace) -> None:
    kept = [r for r in race.rows["laps"] if r["lap_number"] > 5]
    race.rows["laps"] = [{**r, "date_start": None} if r["lap_number"] == 6 else r for r in kept]


def merged_laps(race: InventedRace) -> None:
    third, fourth = (next(r for r in race.rows["laps"] if r["driver_number"] == 4 and r["lap_number"] == lap) for lap in (3, 4))
    third["lap_duration"] += fourth["lap_duration"]
    later(fourth, "date_start", fourth["lap_duration"] - 0.5)
    fourth["lap_duration"] = None


def slow_clock(race: InventedRace) -> None:
    for r in race.rows["laps"]:
        later(r, "date_start", 1.8)


@pytest.mark.parametrize("spoil, says", [
    pytest.param(None, {}, id="nothing broken"),
    pytest.param(positions_of((3,), lambda a: lose(a, 300, 340)), {"gaps": 1}, id="one car lost for 40 s"),
    pytest.param(positions_of((3,), lambda a: freeze(a, 300, 340)), {"gaps": 1}, id="one car frozen for 40 s, 2025 Bahrain"),
    pytest.param(positions_of((), lambda a: lag(a, 300, 340, 5)), {"gaps": 10, "feedDelay": 5}, id="everyone 5 s late, 2025 Canada"),
    pytest.param(positions_of((3,), lambda a: lag(a, 300, 300.6, -0.4)), {}, id="one car ahead for half a second, most races"),
    pytest.param(late_and_missing_stops, {}, id="one stop 270 s late and one missing, 2025 Spain and 2026 Australia"),
    pytest.param(late_lap, {}, id="a lap 11.7 s late, 2025 Britain"),
    pytest.param(lost_laps, {"lapsRestored": 40}, id="the first laps lost, 2025 Miami"),
    pytest.param(merged_laps, {"lapsRestored": 1}, id="two laps run together, 2026 Netherlands"),
    pytest.param(slow_clock, {"slowClock": 1.8}, id="lap times 1.8 s behind, 2026 Austria"),
])
def test_whatever_breaks_the_replay_still_tells_the_truth(spoil, says, tmp_path, monkeypatch):
    shown = export(tmp_path, monkeypatch, spoil)
    shown.tells_the_truth()
    off = shown.off()
    assert np.median(off) < 0.5 and np.percentile(off, 99) < 6
    assert off.max() < 13, "halfway across to the pit lane"
    owned_up = {**{k: shown.d[k] for k in ("feedDelay", "slowClock", "lapsRestored")}, "gaps": len(shown.d["gaps"])}
    assert owned_up == pytest.approx({"feedDelay": 0, "slowClock": 0, "lapsRestored": 0, "gaps": 0, **says}, abs=0.2)


def test_a_circuit_the_feed_cannot_show_is_borrowed_from_another_season(tmp_path, monkeypatch):
    """2026 China: cars were kept on the track all through their stops."""
    def never_in_the_pits(race: InventedRace) -> None:
        race.broken = lambda n, a: np.column_stack([a[:, 0], TRACK.at(race.drives[n].laps(a[:, 0]))])
    shown = export(tmp_path, monkeypatch, never_in_the_pits, borrow=True)
    shown.tells_the_truth()
    assert shown.off().max() < 13


def test_cars_drive_on_between_the_few_points_a_failing_feed_still_shows(tmp_path, monkeypatch):
    """2026 Hungary, from minute 9: a position only changes as the car passes one of about 25 points round the lap."""
    def only_fixed_points(race: InventedRace) -> None:
        def stuck(n: int, a: np.ndarray) -> np.ndarray:
            passed = np.floor(race.drives[n].laps(a[:, 0]) * 25) / 25
            return np.column_stack([a[:, 0], np.where(a[:, :1] > 480, TRACK.at(passed), a[:, 1:])])
        race.broken = stuck
    shown = export(tmp_path, monkeypatch, only_fixed_points, borrow=True)
    shown.tells_the_truth()
    off = shown.off(490, 1395)[:-1]  # the retired car is left at the last point it passed
    assert np.median(off) < 12 and np.percentile(off, 95) < 25 and off.max() < 70
    assert shown.d["filled"]["points"] > 0.5


def test_cars_drive_on_from_timing_when_positions_stop_for_good(tmp_path, monkeypatch):
    """2026 Monaco, after six minutes. Everyone's lap and sector times are still there."""
    shown = export(tmp_path, monkeypatch, positions_of((), lambda a: lose(a, 390, 9999)), borrow=True)
    shown.tells_the_truth(saw_it_park=False)
    off = shown.off(400, 1395)[:-1]  # where the retired car parked, nobody knows: it is left where its last lap began
    assert np.median(off) < 5 and np.percentile(off, 95) < 20 and off.max() < 70
    assert shown.d["filled"]["timing"] > 0.6, "the site says so on screen"
    assert set(shown.d["gaps"]) == {c["code"] for c in shown.d["cars"]}


def test_details_can_be_rebuilt_without_the_positions(tmp_path, monkeypatch):
    """With the stops as they were settled, not as the messages had them."""
    first = export(tmp_path, monkeypatch, late_and_missing_stops)
    assert ex.export_race(2026, 1, tmp_path, force=False, details_only=False) == "already exported"
    monkeypatch.setattr(ex, "fetch_positions", None)
    ex.export_race(2026, 1, tmp_path, force=False, details_only=True)
    assert Exported(tmp_path, first.race).d == first.d

    site = tmp_path / "2026" / "races" / "R01.json"  # a penalty after the race swaps the first two
    race = json.loads(site.read_text())
    race["result"][:2] = [{**race["result"][1], "finish": "1"}, {**race["result"][0], "finish": "2"}]
    site.write_text(json.dumps(race))
    assert "--force" in ex.export_race(2026, 1, tmp_path, force=False, details_only=True), "or each would drive the other's race"
    assert Exported(tmp_path, first.race).d == first.d


def test_a_start_from_the_pit_lane_is_marked_and_leaves_the_order_alone(tmp_path, monkeypatch):
    """In Las Vegas in 2026 the feed still had Lawson 7th at lights out. That slot stayed empty, so nobody moves up."""
    first = export(tmp_path, monkeypatch)
    assert not any("pitStart" in c for c in first.d["cars"])
    site = tmp_path / "2026" / "races" / "R01.json"
    race = json.loads(site.read_text())
    race["result"][2]["grid"] = None
    site.write_text(json.dumps(race))
    ex.export_race(2026, 1, tmp_path, force=False, details_only=True)
    now = Exported(tmp_path, first.race).d
    assert [c["code"] for c in now["cars"] if c.get("pitStart")] == [race["result"][2]["code"]]
    assert now["grid"] == first.d["grid"]


def test_the_index_lists_every_race_and_the_moments_worth_watching(tmp_path, monkeypatch):
    shown = export(tmp_path, monkeypatch, borrow=True)
    ex.write_index(tmp_path)
    races = json.loads((tmp_path / "replay" / "index.json").read_text())["races"]
    assert [(r["season"], r["round"], r["laps"], r["passes"]) for r in races] == [(2025, 1, 14, 1), (2026, 1, 14, 1)]
    line = races[1]  # what the race picker goes by
    home = {c["finish"]: c["code"] for c in shown.d["cars"]}
    assert line["podium"] == [home["1"], home["2"], home["3"]]
    assert line["margin"] == pytest.approx(shown.d["laps"][home["2"]][-1] - shown.d["laps"][home["1"]][-1], abs=0.06)
    assert line["cautions"] == [kind for _, _, kind in shown.d["cautions"]] and line["circuitId"] == shown.d["circuitId"]
    assert line["wet"] is False, "nobody needed wet tyres"
    moments = json.loads((tmp_path / "replay" / "moments.json").read_text())
    assert [m["kind"] for m in moments["AAA"]] == ["win", "win"]
    assert moments["GGG"][0] == {**moments["GGG"][0], "kind": "pass", "other": "FFF", "pos": 6, "lap": 1}
    chart = json.loads((tmp_path / "2026" / "races" / "R01.json").read_text())["laps"]
    assert chart == replay.lap_chart(shown.d) and chart["positions"]["AAA"][-1] == 1, "the race page's lap chart comes from the same clock"
