"""The calendar and the results of a season, as tables."""
from __future__ import annotations

from datetime import time
from functools import lru_cache

import fastf1
import pandas as pd

from . import jolpica

LISTS = {"R": ("results", "Results"), "Q": ("qualifying", "QualifyingResults"), "Sprint": ("sprint", "SprintResults")}
# By FastF1's name for the event, because it writes the countries in more than one way (ISO 3166-1 alpha-2)
COUNTRY_CODES = {
    "Bahrain Grand Prix": "BH", "Saudi Arabian Grand Prix": "SA", "Australian Grand Prix": "AU",
    "Japanese Grand Prix": "JP", "Chinese Grand Prix": "CN", "Miami Grand Prix": "US",
    "Emilia Romagna Grand Prix": "IT", "Monaco Grand Prix": "MC", "Canadian Grand Prix": "CA",
    "Spanish Grand Prix": "ES", "Austrian Grand Prix": "AT", "British Grand Prix": "GB", "Hungarian Grand Prix": "HU",
    "Belgian Grand Prix": "BE", "Dutch Grand Prix": "NL", "Italian Grand Prix": "IT", "Azerbaijan Grand Prix": "AZ",
    "Singapore Grand Prix": "SG", "United States Grand Prix": "US", "Mexico City Grand Prix": "MX",
    "São Paulo Grand Prix": "BR", "Las Vegas Grand Prix": "US", "Qatar Grand Prix": "QA",
    "Abu Dhabi Grand Prix": "AE",
}


@lru_cache(maxsize=None)
def schedule(year: int):
    """FastF1's season calendar, for the names and places of the events (one request per year per process)."""
    return fastf1.get_event_schedule(year, include_testing=False)


def events(year: int) -> list[dict]:
    """FastF1's races of a season and where they are: round, name, location, country_code, date (local) and has_sprint."""
    return [{
        "round": int(e["RoundNumber"]), "name": e["EventName"], "location": e["Location"], "country_code": COUNTRY_CODES.get(e["EventName"], ""),
        "date": e["EventDate"].strftime("%Y-%m-%d") if pd.notna(e["EventDate"]) else None,
        "has_sprint": e["EventFormat"] in ("sprint", "sprint_qualifying", "sprint_shootout"),
    } for _, e in schedule(year).iterrows()]


def race_calendar(year: int) -> pd.DataFrame:
    """Jolpica's calendar: round, raceName, circuitId, lat, long, locality, raceDate, raceTime (UTC), sprintDate.

    circuitId is stable across seasons ("monaco", "catalunya", "madring"), which
    FastF1's Location strings are not ("Monaco" in 2025, "Monte Carlo" in 2026).
    Empty before a season's calendar is published.
    """
    rows = []
    for race in jolpica.fetch(f"{year}/races", "RaceTable"):
        place = race["Circuit"]["Location"]
        rows.append({
            "round": int(race["round"]), "raceName": race["raceName"], "circuitId": race["Circuit"]["circuitId"],
            "lat": float(place["lat"]), "long": float(place["long"]), "locality": place["locality"],
            "raceDate": pd.Timestamp(race["date"]), "raceTime": time.fromisoformat(race["time"]) if race.get("time") else None,
            "sprintDate": pd.Timestamp(race["Sprint"]["date"]) if "Sprint" in race else pd.NaT,
        })
    return pd.DataFrame(rows)


def event(year: int, round_or_name):
    """A FastF1 Event by round number or (fuzzy) event name, without refetching the calendar."""
    sched = schedule(year)
    if isinstance(round_or_name, int):
        return sched.get_event_by_round(round_or_name)
    return sched.get_event_by_name(round_or_name)


def _lap_time(text: str | None):
    seconds = jolpica.lap_seconds(text)
    return pd.Timedelta(round(seconds * 1000), unit="ms") if seconds else pd.NaT


def results(year: int, rnd: int, kind: str) -> pd.DataFrame:
    """One session's results ("R", "Q" or "Sprint") under FastF1's column names, in the order of the classification.

    Raises ValueError if there are none: not yet, or never, like the sprint of a normal weekend.
    """
    path, rows = LISTS[kind]
    race = next((r for r in jolpica.fetch(f"{year}/{path}", "RaceTable", rows) if int(r["round"]) == rnd), None)
    if not race or not race[rows]:
        raise ValueError(f"No {path} for {year} round {rnd}")
    table = []
    for row in race[rows]:
        driver = row["Driver"]
        line = {"Abbreviation": driver.get("code"), "DriverNumber": row.get("number"), "FullName": f"{driver['givenName']} {driver['familyName']}",
                "TeamName": row["Constructor"]["name"], "Position": int(row["position"])}
        if kind == "Q":
            line |= {part: _lap_time(row.get(part)) for part in ("Q1", "Q2", "Q3")}
        else:
            line |= {"GridPosition": int(row["grid"]), "ClassifiedPosition": row["positionText"], "Status": row["status"], "Points": float(row["points"])}
        table.append(line)
    return pd.DataFrame(table)


def race_day(year: int, round_or_name) -> str:
    """ISO date of the Grand Prix itself, for a round on Jolpica's calendar or the name of one of FastF1's events."""
    if isinstance(round_or_name, int):
        calendar = race_calendar(year)
        day = calendar.loc[calendar["round"] == round_or_name, "raceDate"].iloc[0]
    else:
        day = event(year, round_or_name)["EventDate"]
    return pd.Timestamp(day).date().isoformat()
