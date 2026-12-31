"""Circuit outlines for the website, from bacinger/f1-circuits (MIT licence).

Each circuit in utils/circuits.py names its GeoJSON track layout here. `outline_path` projects the lon/lat polyline into a centred 200x200
SVG path so the frontend can draw any circuit at any size.

Source pinned to one commit so exports are reproducible:
https://github.com/bacinger/f1-circuits (Copyright (c) Tomislav Bacinger, MIT)
"""
from __future__ import annotations

import json
import math
import urllib.request
from functools import lru_cache

SOURCE_COMMIT = "fda4a2f74728fa033c81ba8d3b628966a4a095d2"
SOURCE_URL = f"https://raw.githubusercontent.com/bacinger/f1-circuits/{SOURCE_COMMIT}/circuits/{{id}}.geojson"
ATTRIBUTION = "Circuit outlines: bacinger/f1-circuits (MIT)"

@lru_cache(maxsize=None)
def fetch_geojson(circuit_id: str) -> dict:
    url = SOURCE_URL.format(id=circuit_id)
    req = urllib.request.Request(url, headers={"User-Agent": "f1-analytics-dashboard/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def outline_path(geojson: dict, box: float = 200.0) -> dict:
    """{'name': circuit name, 'd': SVG path} centred in a box x box square."""
    feature = next(f for f in geojson["features"] if f["geometry"]["type"] == "LineString")
    coords = feature["geometry"]["coordinates"]
    lat0 = sum(c[1] for c in coords) / len(coords)
    k = math.cos(math.radians(lat0))  # equirectangular: shrink longitude by latitude
    pts = [(lon * k, -lat) for lon, lat, *_ in coords]
    minx, maxx = min(p[0] for p in pts), max(p[0] for p in pts)
    miny, maxy = min(p[1] for p in pts), max(p[1] for p in pts)
    scale = box / max(maxx - minx, maxy - miny)
    ox = (box - (maxx - minx) * scale) / 2
    oy = (box - (maxy - miny) * scale) / 2
    d = "M" + "L".join(f"{(x - minx) * scale + ox:.1f},{(y - miny) * scale + oy:.1f}" for x, y in pts) + "Z"
    return {"name": feature["properties"].get("Name"), "d": d}


def outline_for(outline_id: str) -> dict | None:
    """{'id', 'name', 'd'} for a bacinger circuit id (see utils/circuits.py), or None."""
    if not outline_id:
        return None
    return {"id": outline_id, **outline_path(fetch_geojson(outline_id))}
