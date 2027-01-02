"""Offline tests for qualifying stats, sprints and the coming calendar (no Jolpica or OpenF1 calls)."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from utils import season_extras as extras  # noqa: E402


def official(pos, code, *times):
    return {"position": str(pos), "Driver": {"code": code}, **dict(zip(("Q1", "Q2", "Q3"), times))}


def lap(number, duration, sectors=(20.0, 30.0, 25.0), speed=310, **extra):
    return {"driver_number": number, "lap_duration": duration, "st_speed": speed,
            **{f"duration_sector_{k + 1}": s for k, s in enumerate(sectors)}, **extra}


def test_lap_seconds():
    assert extras.lap_seconds("1:23.456") == 83.456
    assert extras.lap_seconds("59.9") == 59.9
    assert extras.lap_seconds("") is None and extras.lap_seconds(None) is None


def test_qualifying_uses_the_lap_that_counted():
    table = extras.qualifying_table(
        [official(1, "LEC", "1:16.000", "1:15.500", "1:15.000"), official(2, "HAM", "1:16.200", "1:15.400")],
        [lap(16, 75.0, (19.0, 31.0, 25.0), 330), lap(16, 75.5, speed=341), lap(16, None, speed=None),
         lap(44, 75.4, (19.5, 30.9, 25.0), 325), lap(44, 74.9), lap(99, 60.0)],
        {16: "LEC", 44: "HAM"})
    assert table["LEC"] == {"pos": 1, "q": [76.0, 75.5, 75.0], "gap": 0.0, "sectors": [19.0, 31.0, 25.0], "speed": 341, "laps": 2}
    assert table["HAM"]["sectors"] == [19.5, 30.9, 25.0], "not the quicker lap, which was deleted"
    assert table["HAM"]["gap"] == 0.4 and table["HAM"]["q"][2] is None


def test_qualifying_without_openf1_still_has_the_official_times():
    table = extras.qualifying_table([official(1, "LEC", "1:16.000"), official(20, "STR")], [], {})
    assert table["LEC"]["q"] == [76.0, None, None] and table["LEC"]["sectors"] is None and table["LEC"]["speed"] is None
    assert table["STR"] == {"pos": 20, "q": [None, None, None], "gap": None, "sectors": None, "speed": None, "laps": None}, "unknown, not zero"


def test_qualifying_times_come_from_openf1_when_jolpica_has_none():
    """2025 Miami. A driver without a time in an ordinary session is not the same thing."""
    order = [official(1, "LEC", "", "", ""), official(2, "HAM", "", "", "")]
    assert extras.untimed(order) and not extras.untimed([official(1, "LEC", "1:16.000"), official(20, "STR", "")])
    table = extras.qualifying_table(order, [lap(16, 75.0, (19.0, 31.0, 25.0))], {16: "LEC", 44: "HAM"},
                                    [{"driver_number": 16, "duration": [76.0, 75.5, 75.0]}, {"driver_number": 44, "duration": [76.2, 75.4, None]}])
    assert table["LEC"]["q"] == [76.0, 75.5, 75.0] and table["LEC"]["sectors"] == [19.0, 31.0, 25.0]
    assert table["HAM"]["q"] == [76.2, 75.4, None] and table["HAM"]["gap"] == 0.4 and table["HAM"]["laps"] == 0


def test_sprint_rows_match_the_race_result_shape():
    row = {"Driver": {"code": "HAM"}, "Constructor": {"name": "Ferrari"}, "grid": "0", "positionText": "R", "points": "0"}
    win = {**row, "grid": "1", "positionText": "1", "points": "8"}
    assert extras.sprint_rows([win, row]) == [
        {"code": "HAM", "team": "Ferrari", "grid": 1, "finish": "1", "points": 8.0},
        {"code": "HAM", "team": "Ferrari", "grid": None, "finish": "DNF", "points": 0.0}]


def test_calendar_skips_testing_and_cancelled_races():
    meeting = lambda key, name, start, **kw: {"meeting_key": key, "meeting_name": name, "location": name, "country_name": name,  # noqa: E731
                                              "circuit_short_name": name, "date_start": start, **kw}
    session = lambda key, name, start, **kw: {"meeting_key": key, "session_name": name, "date_start": start, "date_end": start, **kw}  # noqa: E731
    events = extras.calendar_events(
        [meeting(3, "China", "2027-03-19"), meeting(1, "Testing", "2027-02-20"), meeting(2, "Bahrain", "2027-03-12"), meeting(4, "Imola", "2027-04-01")],
        [session(1, "Day 1", "2027-02-20"), session(2, "Race", "2027-03-14"), session(2, "Practice 1", "2027-03-12"),
         session(3, "Sprint", "2027-03-20"), session(3, "Race", "2027-03-21"), session(4, "Race", "2027-04-03", is_cancelled=True)])
    assert [(e["round"], e["name"], e["sprint"]) for e in events] == [(1, "Bahrain", False), (2, "China", True)]
    assert [s["name"] for s in events[0]["sessions"]] == ["Practice 1", "Race"]


@pytest.mark.parametrize("season", [2025, 2026])
def test_standings_shape_is_what_jolpica_sends(monkeypatch, season):
    sent = {
        f"{season}/driverstandings": [{"round": "5", "DriverStandings": [
            {"points": "99.5", "wins": "3", "Driver": {"code": "LEC", "givenName": "Charles", "familyName": "Leclerc"},
             "Constructors": [{"name": "Sauber"}, {"name": "Ferrari"}]}]}],
        f"{season}/constructorstandings": [{"round": "5", "ConstructorStandings": [{"points": "120", "wins": "3", "Constructor": {"name": "Ferrari"}}]}],
    }
    monkeypatch.setattr(extras.jolpica, "fetch", lambda path, table, rows: sent[path])
    table = extras.standings(season)
    assert table["round"] == 5 and table["teams"] == [{"pos": 1, "team": "Ferrari", "points": 120, "wins": 3}]
    assert table["drivers"][0]["team"] == "Ferrari", "the team they drive for now"
    assert table["drivers"][0]["points"] == 99.5
