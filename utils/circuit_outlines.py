"""Circuit outlines for the website, from bacinger/f1-circuits (MIT licence).

Each 2025 race config maps (by its FastF1 event name) to a GeoJSON track
layout. `outline_path` projects the lon/lat polyline into a centred 200x200
SVG path so the frontend can draw any circuit at any size.

Source pinned to one commit so exports are reproducible:
https://github.com/bacinger/f1-circuits (Copyright (c) Tomislav Bacinger, MIT)
"""
from __future__ import annotations

import json
import math
import urllib.request

SOURCE_COMMIT = "fda4a2f74728fa033c81ba8d3b628966a4a095d2"
SOURCE_URL = f"https://raw.githubusercontent.com/bacinger/f1-circuits/{SOURCE_COMMIT}/circuits/{{id}}.geojson"
ATTRIBUTION = "Circuit outlines: bacinger/f1-circuits (MIT)"

# RaceConfig.fastf1_name -> bacinger circuit id
CIRCUIT_IDS = {
    "Australia": "au-1953", "China": "cn-2004", "Japan": "jp-1962", "Bahrain": "bh-2002",
    "Saudi Arabia": "sa-2021", "Miami": "us-2022", "Emilia Romagna": "it-1953", "Monaco": "mc-1929",
    "Spain": "es-1991", "Canada": "ca-1978", "Austria": "at-1969", "British": "gb-1948",
    "Belgian": "be-1925", "Hungary": "hu-1986", "Dutch": "nl-1948", "Italian": "it-1922",
    "Azerbaijan": "az-2016", "Singapore": "sg-2008", "United States": "us-2012",
    "Mexico City": "mx-1962", "São Paulo": "br-1940", "Las Vegas": "us-2023",
    "Qatar": "qa-2004", "Abu Dhabi": "ae-2009",
}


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


def outline_for(fastf1_name: str) -> dict | None:
    circuit_id = CIRCUIT_IDS.get(fastf1_name)
    if not circuit_id:
        return None
    return {"id": circuit_id, **outline_path(fetch_geojson(circuit_id))}
