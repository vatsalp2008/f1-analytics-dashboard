"""The race-weekend job against sources that answer late, in part or not at all (no network)."""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts import export_site_data as site, race_weekend as job  # noqa: E402
from utils import backtest, openf1, season_extras, sessions  # noqa: E402

RACE = datetime(2030, 3, 10, 14, 0, tzinfo=timezone.utc)
TEAMS = {"LEC": "Ferrari", "HAM": "Ferrari", "NOR": "McLaren", "VER": "Red Bull"}
GRID = {"LEC": 1, "NOR": 2, "HAM": 3, "VER": 4}


def classified(**finish):
    """A result as Jolpica gives it: classified(NOR=1, LEC=2, HAM="R")."""
    points = {1: "25", 2: "18", 3: "15", 4: "12"}
    return [{"number": "1", "position": str(place), "positionText": str(f), "grid": str(GRID[code]), "status": "Finished" if f == place else "Retired",
             "points": points[place] if f == place else "0", "Driver": {"code": code, "givenName": "Driver", "familyName": code.title()}, "Constructor": {"name": TEAMS[code]}}
            for place, (code, f) in enumerate(finish.items(), 1)]


def qualified(*codes):
    return [{**row, "Q1": f"1:{80 + i - 60}.000"} for i, row in enumerate(classified(**{c: i for i, c in enumerate(codes, 1)}), 1)]


@pytest.fixture
def weekend(monkeypatch, tmp_path):
    """One race on a sprint weekend. A test sets the clock and what each source has; `down` names those that fail."""
    w = SimpleNamespace(now=RACE, known=True, circuit="somewhere_new", faulty=set(), qualifying=None, sprint=None, result=None, table=None, down=set(), forecast="open-meteo", root=tmp_path, calls=0)
    (tmp_path / "circuits.json").write_text("{}")

    def source(name):
        if name in w.down:
            raise ConnectionError(f"{name} is down")

    def get(endpoint, **params):
        source("openf1")
        if endpoint == "sessions":
            days = {"Race": RACE, "Qualifying": RACE - timedelta(days=1)}
            return [{"session_key": 1 if params["session_name"] == "Race" else 2, "date_start": days[params["session_name"]].isoformat()}]
        if endpoint == "drivers":
            return [{"driver_number": i, "name_acronym": code, "full_name": f"Driver {code}", "team_name": TEAMS[code].replace("Bull", "Bull Racing"), "team_colour": "112233"}
                    for i, code in enumerate(TEAMS, 1)]
        if endpoint == "laps":
            return [{"driver_number": i, "lap_number": lap, "lap_duration": 80.0 + i, "date_start": (RACE + timedelta(seconds=lap * (80 + i))).isoformat(),
                     "duration_sector_1": 20.0, "duration_sector_2": 30.0, "duration_sector_3": 30.0 + i, "st_speed": 300 + i} for i in range(1, 5) for lap in (1, 2)]
        return []

    def jolpica(path, table, rows=""):
        source("jolpica")
        season, what = path.split("/")
        if season == "2029":
            source("last year")
        if what == "races":
            return [{"round": "1", "raceName": "Test Grand Prix", "Circuit": {"circuitId": w.circuit, "Location": {"lat": "1", "long": "2", "locality": "Testville"}},
                     "date": "2030-03-10", "time": "14:00:00Z", "Sprint": {"date": "2030-03-09", "time": "10:00:00Z"}}] if season == "2030" and w.known else []
        if what in ("results", "qualifying", "sprint"):
            there = {"results": w.result, "qualifying": w.qualifying, "sprint": w.sprint}[what]
            return [{"round": "1", rows: there}] if there else []
        source("table")
        if not w.table:
            return []
        return [{"round": str(w.table), rows: [{"points": "25", "wins": "1", "Driver": {"code": "NOR", "givenName": "Lando", "familyName": "Norris"},
                                               "Constructors": [{"name": "McLaren"}], "Constructor": {"name": "McLaren"}}]}]

    def model(config, weather_override):
        w.calls += 1
        codes = ["VER", "LEC", "NOR", "HAM"]
        return pd.DataFrame({"Driver": codes, "DriverFullName": codes, "QualifyingPosition": [GRID[c] for c in codes], "RainProbability": weather_override["rain_probability"]})

    def calendar(year):
        source("openf1")
        return {"season": year, "events": [{"round": 1, "circuitId": None, "sessions": [{"name": "Race", "start": RACE.isoformat(), "end": (RACE + timedelta(days=300)).isoformat()}]}]}

    monkeypatch.setattr(openf1, "get", get)
    monkeypatch.setattr(openf1, "is_open", lambda: "openf1" not in w.down)
    monkeypatch.setattr(sessions.jolpica, "fetch", jolpica)
    monkeypatch.setattr(season_extras, "calendar", calendar)
    monkeypatch.setattr(site, "now", lambda: w.now)
    monkeypatch.setattr(site, "run_prediction", model)
    monkeypatch.setattr(site, "fetch_race_day_weather", lambda *where: {"rain_probability": 0.4, "temperature": 21.0, "source": w.forecast})
    monkeypatch.setattr(site, "save_backtest", lambda season, rows: None)
    monkeypatch.setattr(backtest.time, "sleep", lambda s: None)
    monkeypatch.setattr(sessions, "events", lambda year: [  # FastF1 still has a race that was cancelled, and numbers the others after it
        {"round": 1, "location": "Nowhere", "country_code": "NO", "date": "2030-02-24"}, {"round": 2, "location": "Testville", "country_code": "TS", "date": RACE.date().isoformat()}])

    def export_race(season, rnd, root, force, details_only):
        source("replay")
        path = site.race_file(root / "2030", rnd)
        race = site._read(path)
        site._write(root / "replay" / "2030" / f"R{rnd:02d}.json", {"laps": {"LEC": [0.0, 80.0]}, "cars": [
            {"code": r["code"], "finish": r["finish"], **({} if r["grid"] else {"pitStart": True})} for r in race["result"] if r["code"] != "VER"]})
        site._write(path, {**race, "laps": {"total": 2, "positions": {}, "from": "the replay"}})
        return "a replay"

    monkeypatch.setattr(job.export_replay, "export_race", export_race)
    monkeypatch.setattr(job.export_replay, "write_index", lambda root: None)
    monkeypatch.setattr(job, "passes_tests", lambda season, rnd: rnd not in w.faulty)

    def at(hours, **facts):
        for cached in (openf1.session_on, openf1.qualifying_session_key, openf1.driver_info, openf1.acronyms):
            cached.cache_clear()
        vars(w).update(now=RACE + timedelta(hours=hours), **facts)
        job.update(2030, tmp_path)

    w.at, w.race = at, lambda: site._read(tmp_path / "2030" / "races" / "R01.json")
    w.file = lambda *parts: site._read(tmp_path.joinpath(*parts))
    yield w
    for cached in (openf1.session_on, openf1.qualifying_session_key, openf1.driver_info, openf1.acronyms):
        cached.cache_clear()


SATURDAY = {"qualifying": qualified("LEC", "NOR", "HAM"), "sprint": classified(LEC=1, HAM=2)}  # VER set no time
SUNDAY = {**SATURDAY, "result": classified(NOR=1, LEC=2, HAM=3, VER="R"), "table": 1}
LATER = classified(LEC=1, HAM=2, VER="R", NOR="D")


def test_a_weekend_from_qualifying_to_a_late_disqualification(weekend):
    weekend.at(-50)
    assert weekend.race() is None and weekend.file("calendar.json")["season"] == 2030

    weekend.at(-20, **SATURDAY)
    race = weekend.race()
    assert race["status"] == "predicted" and race["forecast"] == {"rain": 0.4, "temp": 21.0}
    assert (race["locality"], race["countryCode"], race["date"]) == ("Testville", "TS", "2030-03-10") and [e["round"] for e in weekend.file("2030", "events.json")] == [1]
    assert race["quali"]["LEC"]["sectors"] and [r["code"] for r in race["sprint"]] == ["LEC", "HAM"]
    assert weekend.file("seasons.json")["next"]["name"] == "Test Grand Prix"
    assert next(e for e in race["entrants"] if e["code"] == "VER") == {"code": "VER", "number": "", "name": "Driver Ver", "team": "Red Bull Racing", "color": "#112233"}

    weekend.at(1, down={"openf1"})  # racing
    assert weekend.race() == race, "nothing is lost while OpenF1 is closed"

    weekend.at(3, **{**SUNDAY, "table": None})
    finished = weekend.race()
    assert finished["status"] == "completed" and finished["predictedLive"] and finished["modelOrder"] == race["modelOrder"]
    assert [r["code"] for r in finished["result"]] == ["NOR", "LEC", "HAM", "VER"] and finished["quali"] == race["quali"] and finished["sprint"] == race["sprint"]
    assert finished["laps"]["total"] == 0 and weekend.file("2030", "standings.json") is None

    weekend.at(7, down=set(), table=1)
    assert weekend.race()["laps"]["total"] == 2 and weekend.file("2030", "standings.json")["round"] == 1
    assert weekend.file("2030", "season.json")["drivers"]["NOR"]["gpPoints"] == 25

    settled = weekend.race()
    weekend.at(24)
    assert weekend.race() == settled and weekend.calls == 1, "the model was asked once, before the race"

    weekend.at(120, result=LATER)
    changed = weekend.race()
    assert [r["code"] for r in changed["result"]] == ["LEC", "HAM", "VER", "NOR"] and changed["result"][-1]["finish"] == "DSQ"
    assert changed["modelOrder"] == race["modelOrder"] and changed["metrics"] != settled["metrics"] and weekend.calls == 1

    weekend.at(15 * 24, **SUNDAY)
    assert weekend.race() == changed, "after two weeks a result is left alone"


@pytest.mark.parametrize("lacking", [{"down": {"openf1"}}, {"forecast": "NEUTRAL_FALLBACK"}, {"sprint": None}])
def test_the_call_waits_for_what_it_should_be_based_on_while_there_is_time(weekend, lacking):
    weekend.at(-20, **{**SATURDAY, **lacking})
    assert weekend.race() is None
    weekend.at(-5)
    assert weekend.race()["status"] == "predicted", "better a call with less behind it than none"
    assert weekend.race()["forecast"] == (None if "forecast" in lacking else {"rain": 0.4, "temp": 21.0})


def test_the_call_waits_for_last_years_calendar(weekend):
    """Without it, it would seem that there was no race here last year."""
    weekend.at(-20, **SATURDAY, down={"last year"})
    assert weekend.race() is None
    weekend.at(-16, down=set())
    assert weekend.race()["status"] == "predicted"


def test_a_call_waits_for_the_race_before_it_but_not_for_one_that_was_cancelled(weekend, monkeypatch):
    there = {1, 2}
    monkeypatch.setattr(site, "race_starts", lambda season: {rnd: RACE - timedelta(weeks=3 - rnd) for rnd in (1, 2, 3)})
    monkeypatch.setattr(site, "has_result", lambda season, rnd: rnd in there)
    monkeypatch.setattr(sessions, "race_day", lambda year, rnd: RACE.date().isoformat())
    weekend.now = RACE - timedelta(hours=20)
    third = SimpleNamespace(season=2030, round_number=3, has_sprint=False, historical_round=None)
    site.gather(third)
    there.remove(1)
    site.gather(third)
    there.remove(2)
    with pytest.raises(LookupError, match="R2"):
        site.gather(third)


def test_a_call_is_never_made_once_the_race_is_on(weekend):
    weekend.at(0.1, **SATURDAY)
    assert weekend.race() is None


@pytest.mark.parametrize("down", ["jolpica", "openf1", "table"])
def test_a_source_that_is_down_holds_up_only_what_needs_it(weekend, down):
    weekend.at(-20, **SATURDAY)
    weekend.at(7, **SUNDAY, down={down})
    assert weekend.race()["status"] == ("predicted" if down == "jolpica" else "completed")
    assert (weekend.file("2030", "standings.json") is None) == (down != "openf1")
    weekend.at(11, down=set())
    assert weekend.race()["status"] == "completed" and weekend.race()["laps"]["total"] == 2 and weekend.file("2030", "standings.json")


def test_what_was_done_is_kept_when_something_else_fails(weekend, monkeypatch):
    def fail(*args):
        raise OSError("no")

    for step in ("rebuild_season", "rebuild_index", "write_standings", "write_calendar", "write_circuits", "add_weekend"):
        monkeypatch.setattr(site, step, fail)
    weekend.at(-20, **SATURDAY)
    assert weekend.race()["status"] == "predicted"


@pytest.mark.parametrize("lacking", [{}, {"down": {"openf1"}}, {"sprint": None}])
def test_a_race_without_a_published_call_still_gets_its_result(weekend, lacking):
    weekend.at(7, **{**SUNDAY, **lacking})
    assert (weekend.race() is None) == bool(lacking), "for a day it waits for everything that the model should have"
    weekend.at(30)
    race = weekend.race()
    assert race["status"] == "completed" and not race["predictedLive"] and weekend.calls == 0
    without_openf1 = {"VER"} if "down" in lacking else set()  # only its entry list says that someone without a time was there
    assert set(race["modelOrder"]) == set(TEAMS) - without_openf1, "the model was run on what was known before the race"


def test_replays_follow_the_result(weekend):
    weekend.at(-20, **SATURDAY)
    weekend.at(7, **SUNDAY)
    replay = lambda: weekend.file("replay", "2030", "R01.json")  # noqa: E731
    job.update_replays(2030, weekend.root, again=False)
    assert [c["code"] for c in replay()["cars"]] == ["NOR", "LEC", "HAM"] and not job.replay_is_due(weekend.root, weekend.race())

    (weekend.root / "replay" / "2030" / "R01.json").write_text(json.dumps({**replay(), "version": "first"}))
    job.update_replays(2030, weekend.root, again=False)
    assert replay()["version"] == "first", "one that's right is left alone"
    job.update_replays(2030, weekend.root, again=True)
    assert "version" not in replay(), "until the last run of the weekend makes it again"

    weekend.at(120, result=LATER)
    assert job.replay_is_due(weekend.root, weekend.race())
    weekend.down = {"openf1"}
    job.update_replays(2030, weekend.root, again=False)
    assert replay()["cars"][0]["code"] == "NOR"
    weekend.down = set()
    job.update_replays(2030, weekend.root, again=False)
    assert [c["code"] for c in replay()["cars"]] == ["LEC", "HAM", "NOR"]


def test_a_replay_that_fails_its_tests_is_taken_back_and_holds_up_no_other(weekend):
    weekend.at(-20, **SATURDAY)
    weekend.at(7, **SUNDAY)
    other = site.race_file(weekend.root / "2030", 2)
    site._write(other, {**weekend.race(), "round": 2})
    weekend.faulty = {1}
    before = weekend.race()
    job.update_replays(2030, weekend.root, again=False)
    assert weekend.file("replay", "2030", "R01.json") is None and weekend.race() == before
    assert weekend.file("replay", "2030", "R02.json") and site._read(other)["laps"]["from"] == "the replay"
    assert "R1: the replay" in job.missing(2030, weekend.root) or weekend.now < RACE + timedelta(hours=12)

    weekend.faulty = set()
    job.update_replays(2030, weekend.root, again=False)
    good = weekend.file("replay", "2030", "R01.json")
    weekend.at(120, result=LATER)
    weekend.faulty = {1}
    job.update_replays(2030, weekend.root, again=False)
    assert weekend.file("replay", "2030", "R01.json") == good, "an older one that's right is better than a new one that isn't"


def test_what_is_missing_after_the_weekend_is_named(weekend):
    gaps = lambda: job.missing(2030, weekend.root)  # noqa: E731
    weekend.at(7)
    assert gaps() == [], "too early to say"
    weekend.at(30)
    assert gaps() == ["R1: the result"]
    weekend.at(-20, **SATURDAY)
    race = weekend.race()
    site._write(site.race_file(weekend.root / "2030", 1), {k: v for k, v in race.items() if k not in ("quali", "sprint")})
    weekend.at(30, **{**SUNDAY, "table": None, "sprint": None}, down={"openf1", "replay"})
    assert gaps() == ["R1: the qualifying stats, beyond the official times", "R1: the sprint", "R1: the replay", "the championship tables after R1"]

    weekend.at(31, **SUNDAY, down=set())
    job.update_replays(2030, weekend.root, again=True)
    assert gaps() == []
    weekend.at(8 * 24, table=None)
    (weekend.root / "replay" / "2030" / "R01.json").unlink()
    assert gaps() == [], "reported once, on the first Monday"


def test_a_season_that_jolpica_does_not_know_is_reported(weekend):
    weekend.at(30, **SUNDAY, known=False)
    assert job.missing(2030, weekend.root) == ["everything: Jolpica has no calendar for 2030"]
    weekend.now = RACE - timedelta(days=30)
    assert job.missing(2030, weekend.root) == []


def test_races_that_got_another_number_after_they_were_published_are_noticed(weekend):
    weekend.at(-20, **SATURDAY)
    assert job.renumbered(2030, weekend.root) == []
    weekend.circuit = "elsewhere"
    assert job.renumbered(2030, weekend.root) == ["R1 was published as the Test Grand Prix, and is another race now"]
    weekend.known = False
    assert job.renumbered(2030, weekend.root) == [], "no calendar says nothing"


def test_the_calendar_says_every_four_weeks_that_it_was_checked(weekend):
    checked = lambda: weekend.file("calendar.json")["checked"]  # noqa: E731
    weekend.at(-24 * 60)
    first = checked()
    weekend.at(-24 * 40)
    assert checked() == first
    weekend.at(-24 * 31)
    assert checked() == (RACE - timedelta(days=31)).date().isoformat()


def test_openf1_answers_about_recent_sessions_are_not_kept_for_ever(monkeypatch):
    kept = {}

    def request(http, endpoint, params, timeout, expire_after):
        kept[endpoint, params.get("session_key") or params.get("year")] = expire_after
        today = datetime.now(timezone.utc)
        return [{"session_key": 7, "date_start": (today - timedelta(days=3)).isoformat()}, {"session_key": 6, "date_start": (today - timedelta(days=30)).isoformat()}]

    monkeypatch.setattr(openf1, "_http", lambda: SimpleNamespace(get=lambda *a, **k: SimpleNamespace(status_code=504)))
    monkeypatch.setattr(openf1, "_request", request)
    monkeypatch.setattr(openf1, "_unsettled", set())
    openf1.get("sessions", year=datetime.now(timezone.utc).year)
    openf1.get("sessions", year=2024)
    openf1.get("laps", session_key=7)
    openf1.get("laps", session_key=6)
    assert kept == {("sessions", datetime.now(timezone.utc).year): timedelta(hours=1), ("sessions", 2024): -1, ("laps", 7): timedelta(hours=1), ("laps", 6): -1}
