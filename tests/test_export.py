"""Offline tests for the site exporter's building blocks (no FastF1, OpenF1 or GitHub calls)."""
import math
import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.predictions_service import build_prediction_payload  # noqa: E402
from scripts.export_site_data import classification  # noqa: E402
from utils import openf1  # noqa: E402
from utils.circuit_outlines import outline_path  # noqa: E402
from utils.race_registry import REGISTRY  # noqa: E402


def _results(rows):
    cols = ["Abbreviation", "DriverNumber", "FullName", "TeamName", "TeamColor",
            "GridPosition", "Position", "ClassifiedPosition", "Status", "Points"]
    return pd.DataFrame(rows, columns=cols)


def test_classification_orders_finishers_and_maps_status_codes():
    df = _results([
        ["HAM", "44", "Lewis Hamilton", "Ferrari", "", 0, 20, "D", "Disqualified", 0],
        ["LEC", "16", "Charles Leclerc", "Ferrari", "DC0000", 2, 1, "1", "Finished", 25],
        ["NOR", "4", "Lando Norris", "McLaren", "FF8000", 1, 19, "R", "Retired", 0],
        [None, "99", "Ghost", "", "", 3, None, "", "", 0],
    ])
    rows = classification(df, info={"HAM": {"color": "#e80020"}})
    assert [r["code"] for r in rows] == ["LEC", "NOR", "HAM"]
    lec, nor, ham = rows
    assert lec["finish"] == "1" and lec["color"] == "#DC0000" and lec["points"] == 25.0
    assert nor["finish"] == "DNF"
    assert ham["finish"] == "DSQ"
    assert ham["grid"] is None, "a pit-lane start (grid 0) has no grid slot"
    assert ham["color"] == "#e80020", "missing FastF1 colours fall back to OpenF1"


def test_prediction_payload_is_json_safe():
    class Config:
        round_number, race_name, fastf1_name, model_type, has_sprint = 8, "Monaco Grand Prix", "Monaco", "xgboost", False

    df = pd.DataFrame({"Driver": ["NOR", "LEC"], "QualifyingTime": [70.1, float("nan")]})
    payload = build_prediction_payload(2025, Config, df)
    assert payload["round"] == 8 and payload["model"] == "xgboost"
    assert payload["predictions"][1] == {"Driver": "LEC", "QualifyingTime": None}
    assert "confidence" not in payload["predictions"][0]


def test_registry_has_every_2025_round_once():
    assert sorted(REGISTRY) == list(range(1, 25))
    for rnd, config in REGISTRY.items():
        assert config.round_number == rnd
        assert config.fastf1_name and config.race_name.endswith("Grand Prix")
        assert -90 <= config.lat <= 90 and -180 <= config.lon <= 180


def _laps(rows):
    return pd.DataFrame(rows, columns=["Driver", "lap_number", "lap_duration", "date_start"])


def test_lap_positions_ranks_drivers_by_when_each_lap_ended(monkeypatch):
    t = "2025-05-25T13:{}+00:00"
    monkeypatch.setattr(openf1, "laps", lambda key: _laps([
        ["NOR", 1, 79.0, t.format("00:00")], ["NOR", 2, 90.0, t.format("01:19")],  # leads lap 1, slow lap 2
        ["LEC", 1, 80.0, t.format("00:00")], ["LEC", 2, 81.0, t.format("01:20")],  # passes NOR on lap 2
        ["HAM", 1, 85.0, t.format("00:00")],                                         # retires after lap 1
    ]))
    out = openf1.lap_positions(1)
    assert out["total"] == 2
    assert out["positions"]["NOR"] == [1, 2]
    assert out["positions"]["LEC"] == [2, 1]
    assert out["positions"]["HAM"] == [3, None]


def test_mean_lap_times_ignores_red_flag_laps(monkeypatch):
    monkeypatch.setattr(openf1, "laps", lambda key: _laps([
        ["VER", 1, 90.0, None], ["VER", 2, 92.0, None], ["VER", 3, 1700.0, None],
        ["PIA", 1, 91.0, None], ["PIA", 2, None, None],
    ]))
    means = openf1.mean_lap_times(1)
    assert means["VER"] == pytest.approx(91.0)
    assert means["PIA"] == pytest.approx(91.0)


def test_outline_path_fits_the_track_in_the_box():
    geo = {"features": [{"properties": {"Name": "Test Ring"}, "geometry": {
        "type": "LineString", "coordinates": [[0, 0], [0.02, 0], [0.02, 0.01], [0, 0.01]]}}]}
    out = outline_path(geo, box=200)
    assert out["name"] == "Test Ring"
    assert out["d"].startswith("M") and out["d"].endswith("Z")
    xy = [tuple(map(float, p.split(","))) for p in out["d"][1:-1].split("L")]
    assert all(0 <= v <= 200 for p in xy for v in p)
    width = max(x for x, _ in xy) - min(x for x, _ in xy)
    assert math.isclose(width, 200, abs_tol=0.2), "the longer side spans the whole box"
