"""Reading Jolpica's lists: pages, patience, and the tables made from them (no network)."""
import sys
from datetime import time, timezone
from pathlib import Path

import pandas as pd
import pytest
import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from utils import jolpica, sessions  # noqa: E402


def garbled():
    r = requests.Response()
    r.status_code, r._content = 200, b"<html>Back soon</html>"
    return r


def reply(status, total=0, wait=None, **table):
    r = requests.Response()
    r.status_code = status
    if wait:
        r.headers["Retry-After"] = str(wait)
    r.json = lambda: {"MRData": {"total": str(total), **table}}
    return r


@pytest.fixture
def server(monkeypatch):
    """Answers requests from a list, in order. `asked` has the offsets, `waits` how long it slept."""
    def serve(*replies):
        left, asked, waits = list(replies), [], []

        def get(url, params, **_):
            asked.append(params["offset"])
            answer = left.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return answer

        monkeypatch.setattr(jolpica.requests, "get", get)
        monkeypatch.setattr(jolpica.time, "sleep", waits.append)
        monkeypatch.setattr(jolpica, "_lists", {})
        return asked, waits
    return serve


def test_a_race_that_falls_on_two_pages_is_joined_again(server, monkeypatch):
    monkeypatch.setattr(jolpica, "PAGE", 2)
    asked, _ = server(reply(200, 3, RaceTable={"season": "2026", "Races": [{"round": "1", "Results": ["a"]}, {"round": "2", "Results": ["b"]}]}),
                      reply(200, 3, RaceTable={"season": "2026", "Races": [{"round": "2", "Results": ["c"]}]}))
    races = jolpica.fetch("2026/results", "RaceTable", "Results")
    assert [(r["round"], r["Results"]) for r in races] == [("1", ["a"]), ("2", ["b", "c"])] and asked == [0, 2]
    assert jolpica.fetch("2026/results", "RaceTable", "Results") is races and asked == [0, 2], "asked for once"


def test_a_busy_jolpica_is_asked_again(server):
    asked, waits = server(reply(429, wait=12), requests.Timeout(), reply(503), reply(200, 1, RaceTable={"Races": [{"round": "1"}]}))
    assert jolpica.fetch("2026/races", "RaceTable") == [{"round": "1"}]
    assert len(asked) == 4 and [w for w in waits if w != jolpica.PAUSE] == [12, 10, 20]
    _, waits = server(garbled(), reply(503, wait="Fri, 31 Dec 1999 23:59:59 GMT"), reply(200, 1, RaceTable={"Races": [{"round": "1"}]}))
    assert jolpica.fetch("2026/races", "RaceTable") == [{"round": "1"}] and [w for w in waits if w != jolpica.PAUSE] == [5, 10]


def test_one_that_wants_to_be_left_alone_for_long_is(server):
    asked, waits = server(reply(429, wait=2700))
    with pytest.raises(requests.RequestException):
        jolpica.fetch("2026/results", "RaceTable", "Results")
    assert len(asked) == 1 and sum(waits) < 1


@pytest.mark.parametrize("trouble", [reply(429), reply(500), requests.ConnectionError(), garbled()])
def test_one_that_stays_busy_is_an_error_and_not_an_empty_list(server, trouble):
    server(*[trouble] * 5)
    with pytest.raises(requests.RequestException) as error:
        sessions.results(2026, 1, "R")
    assert not isinstance(error.value, ValueError), "that would mean there's no result"
    assert not jolpica._lists


def test_sessions_become_tables(monkeypatch):
    driver = {"code": "LEC", "givenName": "Charles", "familyName": "Leclerc"}
    row = {"number": "16", "position": "3", "Driver": driver, "Constructor": {"name": "Ferrari"}}
    lists = {
        "2026/results": [{"round": "2", "Results": [{**row, "positionText": "R", "grid": "0", "status": "Retired", "points": "0"}]}],
        "2026/qualifying": [{"round": "2", "QualifyingResults": [{**row, "Q1": "1:19.507", "Q2": "59.9"}]}],
        "2026/sprint": [],
        "2026/races": [{"round": "2", "raceName": "Chinese Grand Prix", "Circuit": {"circuitId": "shanghai", "Location": {"lat": "31.3", "long": "121.2", "locality": "Shanghai"}},
                        "date": "2026-03-15", "time": "07:00:00Z", "Sprint": {"date": "2026-03-14"}},
                       {"round": "3", "raceName": "Japanese Grand Prix", "Circuit": {"circuitId": "suzuka", "Location": {"lat": "34.8", "long": "136.5", "locality": "Suzuka"}}, "date": "2026-03-29"}],
    }
    monkeypatch.setattr(jolpica, "fetch", lambda path, table, rows="": lists[path])
    race = sessions.results(2026, 2, "R").iloc[0]
    assert (race["Abbreviation"], race["FullName"], race["TeamName"], race["Position"], race["ClassifiedPosition"], race["GridPosition"]) == ("LEC", "Charles Leclerc", "Ferrari", 3, "R", 0)
    quali = sessions.results(2026, 2, "Q").iloc[0]
    assert quali["Q1"].total_seconds() == 79.507 and quali["Q2"].total_seconds() == 59.9 and pd.isna(quali["Q3"])
    for rnd, kind in ((3, "R"), (2, "Sprint")):
        with pytest.raises(ValueError):
            sessions.results(2026, rnd, kind)
    china, japan = (row for _, row in sessions.race_calendar(2026).iterrows())
    assert china["raceTime"] == time(7, tzinfo=timezone.utc) and pd.notna(china["sprintDate"]) and pd.isna(japan["sprintDate"]) and not isinstance(japan["raceTime"], time)
