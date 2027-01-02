"""Minimal OpenF1 client for historical lap data (https://openf1.org).

Why this exists: since 15 Oct 2026 F1's live-timing archive
(livetiming.formula1.com/static) answers 401 unless the request carries an
F1 TV subscription token, so FastF1 can no longer download lap timing on an
empty cache (see theOehrly/Fast-F1#978). Lap times and per-lap positions come
from OpenF1's free historical API instead; results come from Jolpica.

Responses are cached in data/cache/openf1.sqlite, so each session is downloaded
once. Those about the last two weeks are kept for an hour only: OpenF1 fills in
some values hours later. Car positions are never kept: a race is ~65 MB of
JSON, so `get_uncached` reads them without saving them.

Free access stops from half an hour before every session until half an hour
after it, for past sessions as well: everything is answered with a 401.

OpenF1's data is licensed CC BY-NC-SA 4.0 (non-commercial, credit required).
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict
from datetime import date, datetime, timedelta
from functools import lru_cache
from pathlib import Path

import pandas as pd
import requests
import requests_cache

from . import sessions

BASE = "https://api.openf1.org/v1"
CACHE_PATH = Path(__file__).resolve().parents[1] / "data" / "cache" / "openf1"
MIN_INTERVAL = 2.0  # seconds between network requests: the free tier allows 30 a minute (and 3 a second)
AGENT = {"User-Agent": "motorsport-stats/1.0"}
SETTLES = timedelta(days=14)  # what there is of a session can still grow this long after it

_session: requests_cache.CachedSession | None = None
_unsettled: set[int] = set()  # keys of the sessions this recent, and of those to come
_turn = threading.Lock()
_next_call = 0.0


def _wait_turn() -> None:
    """Space out real network calls, across threads, to stay within OpenF1's limit."""
    global _next_call
    with _turn:
        now = time.monotonic()
        wait = max(0.0, _next_call - now)
        _next_call = now + wait + MIN_INTERVAL
    if wait:
        time.sleep(wait)


def _http() -> requests_cache.CachedSession:
    global _session
    if _session is None:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        _session = requests_cache.CachedSession(str(CACHE_PATH), backend="sqlite", expire_after=-1,
                                                allowable_codes=(200,))
        _session.headers.update(AGENT)
    return _session


def is_open() -> bool:
    """Whether OpenF1 answers at the moment. One quick try, because there's nothing to wait for while cars are on track."""
    _wait_turn()
    try:
        return requests.get(f"{BASE}/sessions", params={"session_key": "latest"}, headers=AGENT, timeout=20).ok
    except requests.RequestException:
        return False


def _request(http: requests.Session, endpoint: str, params: dict, timeout: int, **kwargs) -> list[dict]:
    """One throttled GET, retried on timeouts, 429 and 5xx. A 404 means "no rows"."""
    problem = ""
    for attempt in range(6):
        _wait_turn()
        try:
            resp = http.get(f"{BASE}/{endpoint}", params=params, timeout=timeout, **kwargs)
        except (requests.ConnectionError, requests.Timeout) as exc:
            problem = type(exc).__name__
            time.sleep(2 ** attempt)
            continue
        if resp.status_code == 200:
            return resp.json()
        if resp.status_code == 404:
            return []
        if resp.status_code not in (429, 500, 502, 503, 504):
            resp.raise_for_status()
        problem = f"HTTP {resp.status_code}"
        time.sleep(min(60, float(resp.headers.get("Retry-After") or 0) or 3 * 2 ** attempt))
    raise RuntimeError(f"OpenF1 {endpoint} {params} failed after retries ({problem})")


def get(endpoint: str, **params) -> list[dict]:
    """GET /v1/{endpoint}, answered from the local cache when possible."""
    http = _http()
    cached = http.get(f"{BASE}/{endpoint}", params=params, only_if_cached=True)
    settled = params.get("year", 0) < date.today().year and params.get("session_key") not in _unsettled
    rows = cached.json() if cached.status_code == 200 else _request(
        http, endpoint, params, timeout=30, expire_after=-1 if settled else timedelta(hours=1))
    if endpoint == "sessions":
        since = (date.today() - SETTLES).isoformat()
        _unsettled.update(s["session_key"] for s in rows if str(s.get("date_start")) > since)
    return rows


def get_uncached(endpoint: str, params: dict) -> list[dict]:
    """GET /v1/{endpoint} without touching the cache, for responses too big to keep.

    Takes a dict because OpenF1 filters are part of the name, e.g. {"date>": "2026-07-05T14:00:00"}.
    """
    with requests.Session() as http:
        http.headers.update(AGENT)
        return _request(http, endpoint, params, timeout=90)


@lru_cache(maxsize=None)
def session_on(year: int, day: str, session_name: str = "Race") -> int | None:
    """session_key of the session closest to an ISO date, within a day.

    OpenF1 dates are UTC, FastF1's are local, so a Saturday-night race (Las
    Vegas) is a day apart. Cancelled races (2026 Bahrain and Saudi Arabia)
    still appear in OpenF1 but never match a calendar date.
    """
    wanted = date.fromisoformat(day)
    best = None
    for s in get("sessions", year=year, session_name=session_name):
        try:
            gap = abs((date.fromisoformat(str(s.get("date_start", ""))[:10]) - wanted).days)
        except ValueError:
            continue
        if gap <= 1 and (best is None or gap < best[0]):
            best = (gap, int(s["session_key"]))
    return best[1] if best else None


def race_session_key(year: int, round_or_name) -> int | None:
    """OpenF1 session_key of a Grand Prix, matched on the race date FastF1 reports."""
    return session_on(year, sessions.race_day(year, round_or_name))


@lru_cache(maxsize=None)
def qualifying_session_key(year: int, round_or_name) -> int | None:
    """OpenF1 session_key of the Grand Prix qualifying (usually the day before the race)."""
    race_day = date.fromisoformat(sessions.race_day(year, round_or_name))
    best = None
    for s in get("sessions", year=year, session_name="Qualifying"):
        try:
            gap = (race_day - date.fromisoformat(str(s.get("date_start", ""))[:10])).days
        except ValueError:
            continue
        if -1 <= gap <= 3 and (best is None or abs(gap - 1) < best[0]):
            best = (abs(gap - 1), int(s["session_key"]))
    return best[1] if best else None


@lru_cache(maxsize=None)
def acronyms(session_key: int) -> dict[int, str]:
    return {int(d["driver_number"]): d["name_acronym"] for d in get("drivers", session_key=session_key)
            if d.get("name_acronym")}


@lru_cache(maxsize=None)
def driver_info(session_key: int) -> dict[str, dict]:
    """{acronym: {'color': '#rrggbb' or None, 'team': ..., 'name': ...}} for one session."""
    out = {}
    for d in get("drivers", session_key=session_key):
        code = d.get("name_acronym")
        if not code:
            continue
        colour = str(d.get("team_colour") or "").strip().lstrip("#")
        name = " ".join(w.capitalize() if w.isupper() else w for w in str(d.get("full_name") or "").split())  # it says "Max VERSTAPPEN"
        out[code] = {"color": f"#{colour}" if len(colour) == 6 else None, "team": d.get("team_name"), "name": name or None}
    return out


def laps(session_key: int) -> pd.DataFrame:
    """One row per lap: Driver (acronym), lap_number, lap_duration (s), date_start."""
    rows = get("laps", session_key=session_key)
    if not rows:
        return pd.DataFrame(columns=["Driver", "lap_number", "lap_duration", "date_start"])
    df = pd.DataFrame(rows)
    df["Driver"] = df["driver_number"].map(acronyms(session_key))
    return df[["Driver", "lap_number", "lap_duration", "date_start"]].dropna(subset=["Driver"])


def mean_lap_times(session_key: int, outlier_factor: float = 1.5) -> pd.Series:
    """Average race lap time per driver, ignoring laps > outlier_factor x the race median.

    OpenF1 reports red-flag and other interrupted laps at their full wall-clock
    length (e.g. 1714 s at Suzuka 2024); FastF1 left those laps blank, so they
    are dropped here to keep the target comparable.
    """
    df = laps(session_key).dropna(subset=["lap_duration"])
    if df.empty:
        return pd.Series(dtype=float)
    limit = df["lap_duration"].median() * outlier_factor
    return df[df["lap_duration"] <= limit].groupby("Driver")["lap_duration"].mean()


def lap_positions(session_key: int) -> dict:
    """Running order at the end of every lap: {'total': n, 'positions': {code: [pos or None, ...]}}.

    A lap ends when the driver's next lap starts (or start + duration for the
    final lap); ranking everyone's lap-n end time gives the order on lap n.
    """
    df = laps(session_key)
    if df.empty:
        return {"total": 0, "positions": {}}
    starts: dict[str, dict[int, datetime]] = defaultdict(dict)
    durations: dict[str, dict[int, float]] = defaultdict(dict)
    for row in df.itertuples():
        if isinstance(row.date_start, str) and row.date_start:
            starts[row.Driver][int(row.lap_number)] = datetime.fromisoformat(row.date_start)
        if pd.notna(row.lap_duration):
            durations[row.Driver][int(row.lap_number)] = float(row.lap_duration)
    ends: dict[int, dict[str, datetime]] = defaultdict(dict)
    for drv in set(starts) | set(durations):
        for n in set(starts[drv]) | set(durations[drv]):
            if n + 1 in starts[drv]:
                ends[n][drv] = starts[drv][n + 1]
            elif n in starts[drv] and n in durations[drv]:
                ends[n][drv] = starts[drv][n] + timedelta(seconds=durations[drv][n])
    if not ends:
        return {"total": 0, "positions": {}}
    total = max(ends)
    positions = {drv: [None] * total for drv in starts | durations}
    for n in range(1, total + 1):
        for i, (drv, _) in enumerate(sorted(ends.get(n, {}).items(), key=lambda kv: kv[1])):
            positions[drv][n - 1] = i + 1
    return {"total": total, "positions": positions}
