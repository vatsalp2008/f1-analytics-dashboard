"""Offline tests for the site exporter's building blocks (no FastF1, OpenF1 or GitHub calls)."""
import json
import math
import sys
from datetime import timedelta
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.predictions_service import build_prediction_payload  # noqa: E402
from scripts.export_site_data import classification, entrants  # noqa: E402
from utils import openf1  # noqa: E402
from utils.circuit_outlines import outline_path  # noqa: E402
from utils import circuits, sessions  # noqa: E402


def _results(rows):
    cols = ["Abbreviation", "DriverNumber", "FullName", "TeamName", "TeamColor",
            "GridPosition", "Position", "ClassifiedPosition", "Status", "Points"]
    return pd.DataFrame(rows, columns=cols)


def test_classification_orders_finishers_and_maps_status_codes():
    df = _results([
        ["HAM", "44", "Lewis Hamilton", "Ferrari", "", 0, 20, "D", "Disqualified", 0],
        ["LEC", "16", "Charles Leclerc", "Ferrari", "DC0000", 2, 1, "1", "Finished", 25],
        ["NOR", "4", "Lando Norris", "McLaren", "FF8000", 1, 19, "R", "Retired", 0],
        ["BOR", "5", "Gabriel Bortoleto", "Audi", "", 6, 11, "11", "Finished", 0],
        [None, "99", "Ghost", "", "", 3, None, "", "", 0],
    ])
    rows = classification(df, info={"HAM": {"color": "#e80020"}})
    assert [r["code"] for r in rows] == ["LEC", "BOR", "NOR", "HAM"]
    lec, bor, nor, ham = rows
    assert lec["finish"] == "1" and lec["color"] == "#DC0000" and lec["points"] == 25.0
    assert nor["finish"] == "DNF"
    assert ham["finish"] == "DSQ"
    assert lec["grid"] == 2
    assert ham["grid"] is None and bor["grid"] is None, "a pit-lane start has no grid slot: it's 0, or a place after the last car's"
    assert ham["color"] == "#e80020", "missing FastF1 colours fall back to OpenF1"


def test_someone_without_a_qualifying_time_gets_the_official_name_of_their_team():
    quali = _results([["HAD", "6", "Isack Hadjar", "Red Bull", "", None, 1, "", "", 0]])
    call = pd.DataFrame({"Driver": ["HAD", "VER"], "QualifyingPosition": [1, 2], "DriverFullName": ["Isack Hadjar", "VER"]})
    openf1_list = {code: {"team": "Red Bull Racing", "name": name, "color": "#4781d7"} for code, name in (("HAD", "Isack Hadjar"), ("VER", "Max Verstappen"))}
    rows = entrants(call, quali, openf1_list)
    assert [(r["code"], r["name"], r["team"], r["color"]) for r in rows] == [
        ("HAD", "Isack Hadjar", "Red Bull", "#4781d7"), ("VER", "Max Verstappen", "Red Bull", "#4781d7")]


def test_openf1_names_are_written_as_people_write_them(monkeypatch):
    names = {1: "Max VERSTAPPEN", 2: "ZHOU Guanyu", 3: "Nyck DE VRIES", 4: None}
    monkeypatch.setattr(openf1, "get", lambda endpoint, **params: [{"driver_number": n, "name_acronym": str(n), "full_name": name} for n, name in names.items()])
    openf1.driver_info.cache_clear()
    assert [d["name"] for d in openf1.driver_info(-1).values()] == ["Max Verstappen", "Zhou Guanyu", "Nyck De Vries", None]
    openf1.driver_info.cache_clear()


def test_prediction_payload_is_json_safe():
    class Config:
        round_number, race_name, fastf1_name, model_type, has_sprint = 8, "Monaco Grand Prix", "Monaco", "xgboost", False

    df = pd.DataFrame({"Driver": ["NOR", "LEC"], "QualifyingTime": [70.1, float("nan")]})
    payload = build_prediction_payload(2025, Config, df)
    assert payload["round"] == 8 and payload["model"] == "xgboost"
    assert payload["predictions"][1] == {"Driver": "LEC", "QualifyingTime": None}
    assert "confidence" not in payload["predictions"][0]


CALENDARS = {
    2025: pd.DataFrame({
        "round": [9, 24], "raceName": ["Spanish Grand Prix", "Abu Dhabi Grand Prix"],
        "circuitId": ["catalunya", "yas_marina"], "lat": [41.57, 24.47], "long": [2.26, 54.6],
        "locality": ["Barcelona", "Abu Dhabi"], "raceDate": pd.to_datetime(["2025-06-01", "2025-12-07"]),
        "sprintDate": pd.to_datetime([None, None]),
    }),
    2026: pd.DataFrame({
        "round": [6, 7, 14, 16], "circuitId": ["monaco", "catalunya", "madring", "sepang"],
        "raceName": ["Monaco Grand Prix", "Barcelona Grand Prix", "Spanish Grand Prix", "Bahrain Grand Prix in Malaysia"],
        "lat": [43.73, 41.57, 40.47, 2.76], "long": [7.42, 2.26, -3.62, 101.74],
        "locality": ["Monte Carlo", "Barcelona", "Madrid", "Kuala Lumpur"],
        "raceDate": pd.to_datetime(["2026-06-07", "2026-06-14", "2026-09-13", "2026-10-04"]),
        "sprintDate": pd.to_datetime([None, None, None, "2026-10-03"]),
    }),
}


@pytest.fixture
def calendars(monkeypatch):
    monkeypatch.setattr(sessions, "race_calendar", lambda year: CALENDARS.get(year, pd.DataFrame()))


def test_configs_follow_the_circuit_not_the_event_name(calendars):
    barcelona = circuits.config_for(2026, 7)
    madrid = circuits.config_for(2026, 14)
    assert barcelona.historical_round == 9, "2026 Barcelona GP learns from 2025's Spanish GP at the same track"
    assert madrid.historical_round is None, "Madrid is new for 2026: no history"
    assert madrid.race_name == "Spanish Grand Prix"


def test_last_years_calendar_has_to_be_there_to_say_there_was_no_race(calendars, monkeypatch):
    def calendar(year):
        if year == 2025:
            raise ConnectionError("down")
        return CALENDARS[year]

    monkeypatch.setattr(sessions, "race_calendar", calendar)
    with pytest.raises(ConnectionError):
        circuits.config_for(2026, 7)


def test_config_carries_circuit_tuning_and_calendar_facts(calendars):
    monaco = circuits.config_for(2026, 6)
    assert (monaco.season, monaco.round_number, monaco.circuit_id) == (2026, 6, "monaco")
    assert monaco.quali_weight == 0.80 and monaco.model_type == "xgboost" and monaco.circuit_key == "Monaco"
    assert monaco.race_date == "2026-06-07" and not monaco.has_sprint
    sepang = circuits.config_for(2026, 16)
    assert sepang.has_sprint and sepang.quali_weight == 0.50
    assert circuits.season_rounds(2026) == [6, 7, 14, 16]
    assert circuits.season_rounds(2027) == []
    with pytest.raises(KeyError):
        circuits.config_for(2026, 1)


def test_every_circuit_has_an_outline():
    assert all(c.outline for c in circuits.CIRCUITS.values())


def _laps(rows):
    return pd.DataFrame(rows, columns=["Driver", "lap_number", "lap_duration", "date_start"])


def test_lap_positions_ranks_drivers_by_when_each_lap_ended(monkeypatch):
    t = "2025-05-25T13:{}+00:00"
    monkeypatch.setattr(openf1, "laps", lambda key: _laps([
        ["NOR", 1, 79.0, t.format("00:00")], ["NOR", 2, 90.0, t.format("01:19")],  # leads lap 1, slow lap 2
        ["LEC", 1, 80.0, t.format("00:00")], ["LEC", 2, 81.0, t.format("01:20")],  # passes NOR on lap 2
        ["HAM", 1, 85.0, t.format("00:00")],                                         # retires after lap 1
    ]))
    out = openf1.lap_positions(1)
    assert out["total"] == 2
    assert out["positions"]["NOR"] == [1, 2]
    assert out["positions"]["LEC"] == [2, 1]
    assert out["positions"]["HAM"] == [3, None]


def test_mean_lap_times_ignores_red_flag_laps(monkeypatch):
    monkeypatch.setattr(openf1, "laps", lambda key: _laps([
        ["VER", 1, 90.0, None], ["VER", 2, 92.0, None], ["VER", 3, 1700.0, None],
        ["PIA", 1, 91.0, None], ["PIA", 2, None, None],
    ]))
    means = openf1.mean_lap_times(1)
    assert means["VER"] == pytest.approx(91.0)
    assert means["PIA"] == pytest.approx(91.0)


def test_outline_path_fits_the_track_in_the_box():
    geo = {"features": [{"properties": {"Name": "Test Ring"}, "geometry": {
        "type": "LineString", "coordinates": [[0, 0], [0.02, 0], [0.02, 0.01], [0, 0.01]]}}]}
    out = outline_path(geo, box=200)
    assert out["name"] == "Test Ring"
    assert out["d"].startswith("M") and out["d"].endswith("Z")
    xy = [tuple(map(float, p.split(","))) for p in out["d"][1:-1].split("L")]
    assert all(0 <= v <= 200 for p in xy for v in p)
    width = max(x for x, _ in xy) - min(x for x, _ in xy)
    assert math.isclose(width, 200, abs_tol=0.2), "the longer side spans the whole box"


# ─── season-level helpers in the exporter ─────────────────────────────────────
import json  # noqa: E402
from datetime import datetime, time as dtime, timezone  # noqa: E402

from scripts import export_site_data as ex  # noqa: E402


def _race(rnd, finishes, status="completed", circuit="x", rho=0.5, grid_rho=0.6):
    return {"round": rnd, "status": status, "circuitId": circuit,
            "result": [{"code": c, "finish": f} for c, f in finishes.items()],
            "metrics": {"rho": rho, "top3": 1, "mae": 3.0, "gridRho": grid_rho, "gridTop3": 2, "gridMae": 2.5}
            if status == "completed" else None}


def test_season_aggregate_counts_only_scored_races():
    races = [_race(1, {}, rho=0.8, grid_rho=0.6), _race(2, {}, rho=0.2, grid_rho=0.6), _race(3, {}, status="predicted")]
    agg = ex.season_aggregate(races)
    assert agg["races"] == 2 and agg["rho"] == pytest.approx(0.5) and agg["modelBeatsGrid"] == 1
    assert ex.season_aggregate([_race(1, {}, status="scheduled")]) is None


def test_index_points_at_the_next_race_that_has_not_run(tmp_path):
    def season_file(year, races):
        (tmp_path / str(year)).mkdir()
        (tmp_path / str(year) / "season.json").write_text(json.dumps(
            {"season": year, "aggregate": None, "races": races}))
    season_file(2026, [{"round": 1, "name": "A", "date": "2026-03-08", "status": "completed"},
                       {"round": 2, "name": "B", "date": "2026-03-15", "status": "predicted"}])
    season_file(2099, [{"round": 1, "name": "Future GP", "date": "2099-03-08", "status": "predicted"}])
    index = ex.rebuild_index(tmp_path)
    assert index["default"] == 2026, "the default season is the latest with results"
    assert index["next"] == {"season": 2099, "round": 1, "name": "Future GP", "date": "2099-03-08"}, \
        "a past race still awaiting its result is not 'next'"


def test_race_starts_combine_date_and_utc_time(monkeypatch):
    cal = pd.DataFrame({"round": [21, 22], "raceDate": pd.to_datetime(["2026-11-22", "2026-11-29"]),
                        "raceTime": [dtime(4, 0, tzinfo=timezone.utc), None]})
    monkeypatch.setattr(sessions, "race_calendar", lambda year: cal)
    starts = ex.race_starts(2026)
    assert starts[21] == datetime(2026, 11, 22, 4, 0, tzinfo=timezone.utc)
    assert starts[22] == datetime(2026, 11, 29, 12, 0, tzinfo=timezone.utc)


def test_a_driver_who_stopped_goes_back_where_they_were_running():
    def was(finish, grid, *places, season=2026, code="VER"):
        race = {"season": season, "round": 22, "result": [{}] * 20, "laps": {"positions": {code: list(places)}}}
        return ex.place_lost(race, {"code": code, "finish": finish, "grid": grid})
    assert was("DNF", 8, 7, 6, 6, 6, 6, 6, 13) == 6, "they had fallen back before they stopped"
    assert was("DNF", 4, 4, 4, 4, 3, 10, 22) == 4
    assert was("DNF", 8, 19) == 8, "gone on the first lap: from the grid"
    assert was("DNF", 7) == was("DNS", 7) == 7
    assert was("DNF", None) == 20, "from the pit lane"
    assert was("DSQ", 3, 9, 9, 9, 9, 2) == 2, "they had finished"
    assert was("DSQ", 5, 5, 5, 5, season=2025, code="PIA") == 4, "a penalty for someone else had moved them up"


def test_sprints_keep_everyone_and_what_each_place_scored():
    row = lambda code, finish, grid, points=0.0: {"code": code, "finish": finish, "grid": grid, "points": points}  # noqa: E731
    races = [{"round": 4}, {"round": 5, "sprint": [row("NOR", "1", 2, 8.0), row("VER", "3", 1), row("PIA", "2", 3, 7.0), row("ALB", "DNS", None)]}]
    assert ex.sprint_results(races) == {5: {"order": ["NOR", "PIA", "VER"], "points": [8.0, 7.0], "out": [{"code": "ALB", "finish": "DNS", "was": 4}]}}


def test_a_new_circuit_says_from_when_it_can_come_up(tmp_path, monkeypatch):
    """The daily challenge deals from circuits.json, and what it asked on the days before must not change."""
    monkeypatch.setattr(ex, "circuit_card", lambda circuit_id, outline: {"name": circuit_id})
    (tmp_path / "calendar.json").write_text('{"events": [{"circuitId": "monza"}]}')
    ex.write_circuits(tmp_path)
    assert json.loads((tmp_path / "circuits.json").read_text()) == {"monza": {"name": "monza"}}  # there from the start

    (tmp_path / "calendar.json").write_text('{"events": [{"circuitId": "monza"}, {"circuitId": "spa"}]}')
    ex.write_circuits(tmp_path)
    circuits = json.loads((tmp_path / "circuits.json").read_text())
    assert circuits["monza"] == {"name": "monza"}
    assert circuits["spa"]["since"] == (ex.now().date() + timedelta(days=2)).isoformat()  # when today's puzzle is over everywhere
    ex.write_circuits(tmp_path)
    assert json.loads((tmp_path / "circuits.json").read_text()) == circuits
