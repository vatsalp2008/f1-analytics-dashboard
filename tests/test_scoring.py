"""Offline tests for backtest scoring, season metrics and the site exporter helpers.

Run: f1env/bin/python -m pytest -q
"""
import math
import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from utils.backtest import aggregate, score  # noqa: E402
from utils.season_metrics import calculate_consistency_and_reliability  # noqa: E402
from utils.predictor import compute_season_metrics, finishing_positions  # noqa: E402
from scripts.export_site_data import driver_summaries  # noqa: E402

DRIVERS = ["VER", "NOR", "LEC", "PIA", "HAM", "RUS"]


def _pred(order):
    return pd.DataFrame({"Driver": order})


def test_score_perfect_order():
    actual = {d: i + 1 for i, d in enumerate(DRIVERS)}
    s = score(_pred(DRIVERS), actual)
    assert s["spearman_rho"] == pytest.approx(1.0)
    assert s["top3_hit_rate"] == 3
    assert s["mae_position"] == 0
    assert s["n_drivers"] == len(DRIVERS)


def test_score_reversed_order():
    actual = {d: i + 1 for i, d in enumerate(DRIVERS)}
    s = score(_pred(list(reversed(DRIVERS))), actual)
    assert s["spearman_rho"] == pytest.approx(-1.0)
    assert s["top3_hit_rate"] == 0


def test_score_ignores_drivers_missing_from_actual():
    actual = {"VER": 1, "NOR": 2, "LEC": 3}
    s = score(_pred(["VER", "XXX", "NOR", "LEC"]), actual)
    assert s["n_drivers"] == 3
    assert s["top3_hit_rate"] == 2  # predicted top 3 = VER, XXX, NOR


def test_score_too_few_drivers_is_nan():
    s = score(_pred(["VER", "NOR"]), {"VER": 1, "NOR": 2})
    assert math.isnan(s["spearman_rho"])


def test_aggregate_compares_model_with_grid():
    df = pd.DataFrame({
        "spearman_rho": [0.8, 0.4], "top3_hit_rate": [3, 1], "weighted_position_err": [5, 9], "mae_position": [2, 4],
        "baseline_spearman_rho": [0.7, 0.6], "baseline_top3_hit_rate": [2, 2],
        "baseline_weighted_position_err": [6, 7], "baseline_mae_position": [3, 3],
    })
    a = aggregate(df)
    assert a["mean_spearman_rho"] == pytest.approx(0.6)
    assert a["baseline_mean_spearman_rho"] == pytest.approx(0.65)
    assert a["races_model_beats_grid"] == 1
    assert a["n_races"] == 2


def test_consistency_excludes_dnfs_and_reliability_counts_them():
    season = {"A": {"VER": 1, "HAM": 14}, "B": {"VER": 1, "HAM": 5}, "C": {"VER": 1, "HAM": 5}}
    consistency, reliability = calculate_consistency_and_reliability(season, {"A": {"HAM"}})
    assert consistency["VER"] == 1.0  # std 0 -> 1 / (1 + 0)
    assert consistency["HAM"] == 1.0  # the retirement (running order 14) is excluded from the spread
    assert reliability["HAM"] == pytest.approx(2 / 3)
    assert reliability["VER"] == 1.0


def test_classified_p19_and_p20_in_a_22_car_race_are_not_dnfs():
    race = {f"D{i:02d}": i for i in range(1, 23)}
    consistency, reliability = calculate_consistency_and_reliability(
        {"A": race, "B": race}, {"A": {"D21", "D22"}, "B": {"D22"}})
    assert reliability["D19"] == reliability["D20"] == 1.0
    assert reliability["D21"] == pytest.approx(0.5)
    assert reliability["D22"] == 0.0


def test_finishing_positions_reads_the_official_classification():
    results = pd.DataFrame({
        "Abbreviation": ["ANT", "BOT", "PER", "STR"],
        "Position": [1, 19, 20, 21],
        "ClassifiedPosition": ["1", "19", "20", "R"],
    })
    positions, out = finishing_positions(results)
    assert positions == {"ANT": 1, "BOT": 19, "PER": 20, "STR": 21}
    assert out == {"STR"}


def test_recent_form_scales_with_field_size():
    races = {"A": {f"D{i:02d}": i for i in range(1, 23)}}
    form = compute_season_metrics(races, {})["recent_form"]
    assert form["D01"] == pytest.approx(22)  # 23 - P1
    assert form["D22"] == pytest.approx(1)


def test_momentum_sign_rewards_improvement():
    races = {f"R{i}": {"UP": 10 - 2 * i, "DOWN": 2 + 2 * i} for i in range(6)}
    m = compute_season_metrics(races, {})["momentum"]
    assert m["UP"] > 0 > m["DOWN"]


def test_driver_summaries_from_exported_races():
    races = [
        {"round": 1, "grid": ["HAM", "LEC"], "modelOrder": ["LEC", "HAM"], "result": [
            {"code": "LEC", "name": "Charles Leclerc", "team": "Ferrari", "color": "#e8002d", "number": "16", "grid": 2, "finish": "1", "points": 25.0},
            {"code": "HAM", "name": "Lewis Hamilton", "team": "Ferrari", "color": "#e8002d", "number": "44", "grid": 4, "finish": "DNF", "points": 0.0},
        ]},
        {"round": 2, "grid": ["LEC", "HAM"], "modelOrder": ["HAM", "LEC"], "result": [
            {"code": "LEC", "name": "Charles Leclerc", "team": "Ferrari", "color": "#e8002d", "number": "16", "grid": 1, "finish": "5", "points": 10.0},
            {"code": "HAM", "name": "Lewis Hamilton", "team": "Ferrari", "color": "#e8002d", "number": "44", "grid": 3, "finish": "3", "points": 15.0},
        ]},
    ]
    d = driver_summaries(races)
    assert d["LEC"]["podiums"] == 1 and d["LEC"]["avgFinish"] == 3 and d["LEC"]["bestFinish"] == 1
    assert d["LEC"]["avgPredicted"] == 1.5 and d["LEC"]["avgModelError"] == 1.5  # (|1-1| + |2-5|) / 2
    assert d["HAM"]["notClassified"] == 1 and d["HAM"]["podiums"] == 1
    assert d["HAM"]["avgModelError"] == 2.0  # only the classified round counts: |1-3|


def test_qualifying_places_come_from_the_grid_until_the_stats_are_in():
    row = {"name": "", "team": "", "color": "", "number": "", "grid": 1, "finish": "1", "points": 0.0}
    race = {"round": 1, "grid": ["LEC", "HAM"], "modelOrder": ["LEC", "HAM"], "result": [{**row, "code": "HAM"}, {**row, "code": "LEC"}]}
    places = lambda races: {code: d["rounds"][0]["quali"] for code, d in driver_summaries(races).items()}  # noqa: E731
    assert places([race]) == {"LEC": 1, "HAM": 2}
    assert places([{**race, "quali": {"LEC": {"pos": 1}}}]) == {"LEC": 1, "HAM": None}, "with the stats in, no time means no place"
