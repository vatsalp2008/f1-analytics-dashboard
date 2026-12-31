"""Load each FastF1 schedule and session result at most once per process.

FastF1 enforces a hard client-side limit of 500 uncached requests per hour.
Since F1's timing archive started answering 401 (see utils/openf1.py), every
session load and every schedule lookup makes requests that fail, are never
cached, and still count against that limit. A backtest reloads earlier races
for every round, so without memoisation it hits the limit around round 12.
"""
from __future__ import annotations

from functools import lru_cache

import fastf1
import pandas as pd

# Results are all the model needs; skip laps, car telemetry, weather and messages.
RESULTS_ONLY = dict(laps=False, telemetry=False, weather=False, messages=False)

_RESULTS: dict[tuple, tuple] = {}


@lru_cache(maxsize=None)
def schedule(year: int):
    """The season calendar (one request per year per process)."""
    return fastf1.get_event_schedule(year, include_testing=False)


@lru_cache(maxsize=None)
def race_calendar(year: int) -> pd.DataFrame:
    """Jolpica (Ergast) calendar: round, raceName, circuitId, lat, long, locality, raceDate, sprintDate.

    circuitId is stable across seasons ("monaco", "catalunya", "madring"), which
    FastF1's Location strings are not ("Monaco" in 2025, "Monte Carlo" in 2026).
    Empty before a season's calendar is published.
    """
    from fastf1.ergast import Ergast

    df = Ergast().get_race_schedule(year)
    return pd.DataFrame(df) if df is not None else pd.DataFrame()


def event(year: int, round_or_name):
    """A FastF1 Event by round number or (fuzzy) event name, without refetching the calendar."""
    sched = schedule(year)
    if isinstance(round_or_name, int):
        return sched.get_event_by_round(round_or_name)
    return sched.get_event_by_name(round_or_name)


def results(year: int, round_or_name, kind: str) -> tuple:
    """(Event, results DataFrame) for one session, loaded once per process.

    Raises ValueError if the session doesn't exist (e.g. a Sprint on a normal
    weekend). Failed loads aren't memoised, so they can be retried.
    """
    key = (year, round_or_name, kind)
    if key not in _RESULTS:
        ev = event(year, round_or_name)
        session = ev.get_session(kind)
        session.load(**RESULTS_ONLY)
        res = session.results
        if res is None or len(res) == 0:
            raise ValueError(f"No results for {year} {round_or_name} {kind}")
        _RESULTS[key] = (ev, res.copy())
    return _RESULTS[key]


def race_day(year: int, round_or_name) -> str:
    """ISO date of the Grand Prix itself."""
    return pd.Timestamp(event(year, round_or_name)["EventDate"]).date().isoformat()
