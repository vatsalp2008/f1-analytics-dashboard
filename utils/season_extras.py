"""What the site shows around the races: qualifying stats, sprints, championship tables and the coming calendar.

Official times, sprint results and standings come from Jolpica. Sector times
and speed-trap readings come from OpenF1, and so does the next season's
calendar, which it lists (with every session's start time) months before
Jolpica does.
"""
from __future__ import annotations

import time
from collections import defaultdict

import requests

from . import openf1
from .circuit_outlines import BY_OPENF1_NAME

JOLPICA = "https://api.jolpi.ca/ergast/f1"
PAGE = 100  # Jolpica's largest page
PARTS = ("Q1", "Q2", "Q3")
FINISH_CODES = {"R": "DNF", "D": "DSQ", "E": "EXCL", "W": "DNS", "F": "DNQ", "N": "NC"}  # as in the race files
_pages: dict[str, list[dict]] = {}


def jolpica(path: str, table: str, rows: str) -> list[dict]:
    """Every entry of a Jolpica table, across pages, with each race's `rows` joined back together."""
    if path in _pages:
        return _pages[path]
    merged: dict[str, dict] = {}
    offset, total = 0, 1
    while offset < total:
        for attempt in range(5):
            r = requests.get(f"{JOLPICA}/{path}.json", params={"limit": PAGE, "offset": offset}, timeout=30,
                             headers={"User-Agent": "motorsport-stats/1.0"})
            if r.status_code != 429:
                break
            time.sleep(5 * (attempt + 1))
        r.raise_for_status()
        data = r.json()["MRData"]
        total = int(data["total"])
        for entry in next(v for k, v in data[table].items() if isinstance(v, list)):
            kept = merged.setdefault(entry["round"], {**entry, rows: []})
            kept[rows] += entry.get(rows, [])
        offset += PAGE
        time.sleep(0.5)  # Jolpica allows four requests a second
    _pages[path] = list(merged.values())
    return _pages[path]


def lap_seconds(text: str | None) -> float | None:
    """"1:23.456" to 83.456."""
    if not text:
        return None
    minutes, _, rest = text.rpartition(":")
    return round(int(minutes or 0) * 60 + float(rest), 3)


# ─── qualifying ───────────────────────────────────────────────────────────────

def untimed(official: list[dict]) -> bool:
    """Whether Jolpica has a session's order but nobody's times (2025 Miami)."""
    return not any(row.get(part) for row in official for part in PARTS)


def qualifying_table(official: list[dict], laps: list[dict], codes: dict[int, str], results: list[dict] = ()) -> dict[str, dict]:
    """{code: qualifying stats} for one session. `results` is OpenF1's own classification, for a session that is `untimed`.

      pos      qualifying position
      q        best time in Q1, Q2 and Q3 (seconds; None where there wasn't one)
      gap      behind pole, comparing each driver's time in the last part they reached
      sectors  the three sector times of that lap
      speed    fastest speed-trap reading all session, km/h
      laps     timed laps, or None if OpenF1 has none from the whole session (2025 Azerbaijan)
    """
    openf1_times = {codes.get(r["driver_number"]): r["duration"] for r in results if isinstance(r.get("duration"), list)}
    driven = defaultdict(list)
    for lap in laps:
        if lap["driver_number"] in codes:
            driven[codes[lap["driver_number"]]].append(lap)
    out: dict[str, dict] = {}
    for row in official:
        code = row["Driver"].get("code")
        times = openf1_times.get(code) or [lap_seconds(row.get(part)) for part in PARTS]
        mine = driven.get(code, [])
        final = next((t for t in reversed(times) if t), None)
        timed = [lap for lap in mine if lap.get("lap_duration")]
        lap = min(timed, key=lambda x: abs(x["lap_duration"] - final), default=None) if final else None
        if lap and abs(lap["lap_duration"] - final) > 0.05:
            lap = None  # OpenF1 doesn't have the lap that counted
        sectors = [lap.get(f"duration_sector_{k}") for k in (1, 2, 3)] if lap else None
        speeds = [x["st_speed"] for x in mine if x.get("st_speed")]
        out[code] = {"pos": int(row["position"]), "q": times, "gap": None,
                     "sectors": sectors if sectors and all(sectors) else None,
                     "speed": max(speeds) if speeds else None, "laps": len(timed) if laps else None}
    pole = next((t for d in out.values() if d["pos"] == 1 for t in reversed(d["q"]) if t), None)
    for d in out.values():
        final = next((t for t in reversed(d["q"]) if t), None)
        d["gap"] = round(final - pole, 3) if pole and final else None
    return out


def qualifying_stats(season: int, rnd: int, session_key: int | None) -> dict[str, dict] | None:
    races = {int(r["round"]): r for r in jolpica(f"{season}/qualifying", "RaceTable", "QualifyingResults")}
    if rnd not in races:
        return None
    official = races[rnd]["QualifyingResults"]
    if session_key is None:
        return qualifying_table(official, [], {})
    results = openf1.get("session_result", session_key=session_key) if untimed(official) else []
    return qualifying_table(official, openf1.get("laps", session_key=session_key), openf1.acronyms(session_key), results)


# ─── sprints and standings ────────────────────────────────────────────────────

def grid_slot(number: int | None, cars: int) -> int | None:
    """Where a car stood on the grid, or None for the pit lane: Jolpica says 0 then, or a place after the last car's."""
    return number if number and number <= cars else None


def sprint_rows(results: list[dict]) -> list[dict]:
    """A sprint's classification, in the shape of the race files' `result`."""
    return [{
        "code": r["Driver"].get("code"), "team": r["Constructor"]["name"], "grid": grid_slot(int(r["grid"]), len(results)),
        "finish": r["positionText"] if r["positionText"].isdigit() else FINISH_CODES.get(r["positionText"], "NC"),
        "points": float(r["points"]),
    } for r in results]


def sprints(season: int) -> dict[int, list[dict]]:
    return {int(r["round"]): sprint_rows(r["SprintResults"]) for r in jolpica(f"{season}/sprint", "RaceTable", "SprintResults")}


def standings(season: int) -> dict | None:
    """Both championship tables after the latest round, or None before the first race."""
    drivers = jolpica(f"{season}/driverstandings", "StandingsTable", "DriverStandings")
    teams = jolpica(f"{season}/constructorstandings", "StandingsTable", "ConstructorStandings")
    if not drivers or not teams:
        return None
    number = lambda text: float(text) if float(text) % 1 else int(float(text))  # noqa: E731
    return {
        "season": season, "round": int(drivers[-1]["round"]),
        "drivers": [{"pos": i + 1, "code": d["Driver"].get("code"), "name": f"{d['Driver']['givenName']} {d['Driver']['familyName']}",
                     "team": d["Constructors"][-1]["name"] if d["Constructors"] else "", "points": number(d["points"]), "wins": int(d["wins"])}
                    for i, d in enumerate(drivers[-1]["DriverStandings"])],
        "teams": [{"pos": i + 1, "team": t["Constructor"]["name"], "points": number(t["points"]), "wins": int(t["wins"])}
                  for i, t in enumerate(teams[-1]["ConstructorStandings"])],
        "source": "Jolpica F1 (api.jolpi.ca)",
    }


# ─── the coming season ────────────────────────────────────────────────────────

def calendar_events(meetings: list[dict], sessions: list[dict]) -> list[dict]:
    """Race weekends in date order, each with its sessions. Testing and cancelled events are left out."""
    by_meeting = defaultdict(list)
    for s in sessions:
        if not s.get("is_cancelled"):
            by_meeting[s["meeting_key"]].append(s)
    events = []
    for m in sorted(meetings, key=lambda m: m["date_start"]):
        rows = sorted(by_meeting.get(m["meeting_key"], []), key=lambda s: s["date_start"])
        if m.get("is_cancelled") or not any(s["session_name"] == "Race" for s in rows):
            continue
        events.append({
            "round": len(events) + 1, "name": m["meeting_name"], "location": m["location"], "country": m["country_name"],
            "circuitId": BY_OPENF1_NAME.get(m["circuit_short_name"]), "circuit": m["circuit_short_name"],
            "offset": m.get("gmt_offset"),
            "sprint": any(s["session_name"] == "Sprint" for s in rows),
            "sessions": [{"name": s["session_name"], "start": s["date_start"], "end": s["date_end"]} for s in rows],
        })
    return events


def calendar(season: int) -> dict | None:
    """A season's race weekends with every session's time, or None if OpenF1 doesn't list them yet.

    Not cached: times still move before the season starts.
    """
    events = calendar_events(openf1.get_uncached("meetings", {"year": season}), openf1.get_uncached("sessions", {"year": season}))
    return {"season": season, "events": events, "source": "OpenF1 (openf1.org), CC BY-NC-SA 4.0"} if events else None
