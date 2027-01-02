"""Results, qualifying, sprints, championship tables and calendars from Jolpica (api.jolpi.ca), the successor of Ergast.

A season comes as one list, a hundred rows to a page. FastF1 reads the same source, but with a request for every
session: late in a season that runs into Jolpica's limits (four a second, 500 an hour), and FastF1 then reports
that the session has no result, which is not the same thing.
"""
from __future__ import annotations

import time

import requests

BASE = "https://api.jolpi.ca/ergast/f1"
PAGE = 100  # the largest page there is
PAUSE = 0.5  # seconds before every request
KEPT = 600  # seconds an answer may be used again, as its own headers say
LONGEST = 60  # seconds to wait for it at a time. If it wants more, whoever asked can better come back later

_lists: dict[str, tuple[float, list[dict]]] = {}


def _page(path: str, offset: int) -> dict:
    """One page of a list, asked for again while Jolpica is busy or doesn't answer properly."""
    for wait in (5, 10, 20, 40, None):
        time.sleep(PAUSE)
        try:
            r = requests.get(f"{BASE}/{path}.json", params={"limit": PAGE, "offset": offset}, timeout=30, headers={"User-Agent": "motorsport-stats/1.0"})
            if r.status_code != 429 and r.status_code < 500:
                r.raise_for_status()
                return r.json()["MRData"]
            problem, asks = f"{r.status_code} {r.reason}", r.headers.get("Retry-After", "")
        except (requests.ConnectionError, requests.Timeout, requests.JSONDecodeError) as exc:
            problem, asks = f"{type(exc).__name__}: {exc}", ""
        asks = int(asks) if asks.isdigit() else 0
        if wait is None or asks > LONGEST:
            break
        time.sleep(max(wait, asks))
    raise requests.ConnectionError(f"Jolpica doesn't answer ({problem})")  # not a ValueError, as JSON's own is: that would mean there's no result


def fetch(path: str, table: str, rows: str = "") -> list[dict]:
    """Every entry of a list such as "2026/results".

    `rows` names what each entry holds: those of a race that fell on two pages are joined again.
    """
    if path not in _lists or time.monotonic() - _lists[path][0] > KEPT:
        entries: dict[str, dict] = {}
        offset, total = 0, 1
        while offset < total:
            page = _page(path, offset)
            total = int(page["total"])
            for entry in next(v for v in page[table].values() if isinstance(v, list)):
                kept = entries.setdefault(entry["round"], {**entry, **({rows: []} if rows else {})})
                if rows:
                    kept[rows] += entry.get(rows, [])
            offset += PAGE
        _lists[path] = time.monotonic(), list(entries.values())
    return _lists[path][1]


def lap_seconds(text: str | None) -> float | None:
    """"1:23.456" to 83.456."""
    if not text:
        return None
    minutes, _, rest = text.rpartition(":")
    return round(int(minutes or 0) * 60 + float(rest), 3)
