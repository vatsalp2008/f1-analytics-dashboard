"""Shared season-level metrics: track-specialist factors and DNF-aware consistency/reliability.

`TRACK_SPECIALISTS` is a per-circuit, per-driver multiplier on lap time. Lower = faster
at this circuit. Hand-curated; covers 6 circuits (Albert Park, Shanghai, Suzuka, Bahrain,
Monaco, Interlagos). A FastF1-derived rank-based replacement was prototyped in
`utils/track_specialists.py` but **regressed the backtest by 0.014 ρ**, so the hand-coded
values are still authoritative. See backtest_results/2025_fastf1_specialists.json for the
comparison run.
"""
import numpy as np

# Per-driver multiplier on lap time, keyed by circuit then driver code.
# Lower = faster at this circuit. Default 1.0 = no track-specific signal.
TRACK_SPECIALISTS = {
    "Albert Park": {
        "VER": 0.98, "HAM": 0.97, "LEC": 0.99, "NOR": 0.99,
        "PIA": 0.98, "RUS": 0.99, "SAI": 1.00, "ALO": 0.98,
        "TSU": 1.01, "OCO": 1.01, "GAS": 1.00, "STR": 1.02,
        "ALB": 1.01, "HUL": 1.02,
    },
    "Shanghai": {
        "VER": 0.97, "HAM": 0.96, "LEC": 0.99, "NOR": 1.00,
        "PIA": 1.01, "RUS": 0.99, "SAI": 1.00, "ALO": 0.98,
        "TSU": 1.01, "OCO": 1.01, "GAS": 1.00, "STR": 1.02,
        "ALB": 1.01, "HUL": 1.02, "ANT": 1.02, "BEA": 1.02,
        "LAW": 1.01, "DOO": 1.02, "HAD": 1.02, "BOR": 1.02,
    },
    "Suzuka": {
        "VER": 0.96, "HAM": 0.97, "ALO": 0.98, "TSU": 0.98,
        "SAI": 0.99, "LEC": 0.99, "NOR": 1.00, "RUS": 1.00,
        "PIA": 1.01, "GAS": 1.01, "OCO": 1.01, "STR": 1.02,
        "ALB": 1.01, "HUL": 1.02, "ANT": 1.03, "BEA": 1.03,
        "LAW": 1.02, "DOO": 1.03, "BOR": 1.03, "HAD": 1.03,
    },
    "Bahrain": {
        "VER": 0.96, "HAM": 0.97, "LEC": 0.98, "SAI": 0.99,
        "NOR": 0.99, "RUS": 1.00, "ALO": 0.98, "PIA": 1.01,
    },
    "Monaco": {
        "LEC": 0.95, "ALO": 0.96, "HAM": 0.97, "VER": 0.98,
        "SAI": 0.99, "RUS": 1.00, "NOR": 1.01, "PIA": 1.02,
    },
    "Interlagos": {
        "VER": 0.96, "HAM": 0.95, "RUS": 0.97, "ALO": 0.98,
        "LEC": 0.99, "SAI": 0.99, "NOR": 1.00, "PIA": 1.01,
        "GAS": 1.00, "TSU": 1.01, "OCO": 1.00, "STR": 1.02,
        "ALB": 1.01, "HUL": 1.02, "ANT": 1.03, "BEA": 1.03,
        "LAW": 1.02, "DOO": 1.03, "BOR": 1.03, "HAD": 1.03,
    },
}


def calculate_consistency_and_reliability(season_results, not_classified=None):
    """Stability when running + share of races finished, computed per driver.

    Args:
        season_results: dict mapping race name → {driver_code: finishing order}.
        not_classified: dict mapping race name → set of drivers who retired, were
            disqualified or didn't start (from the official classification).
            Those results are excluded from the consistency spread and count
            against reliability. Finishing order alone can't identify them: a
            retirement still gets a running-order number, and with 22 cars a
            classified P19 or P20 is common.

    Returns:
        (consistency, reliability) — two dicts mapping driver_code → score.
        consistency = 1 / (1 + std(finished_positions)), in (0, 1].
        reliability = finished_count / total_count, in [0, 1].
        Both default to 0.5 when there's not enough data.
    """
    not_classified = not_classified or {}
    consistency = {}
    reliability = {}

    all_drivers = set().union(*[set(r.keys()) for r in season_results.values()])

    for driver in all_drivers:
        entries = [
            (race[driver], driver in not_classified.get(name, ()))
            for name, race in season_results.items()
            if driver in race
        ]
        finished = [p for p, out in entries if not out]

        consistency[driver] = 1 / (1 + np.std(finished)) if len(finished) > 1 else 0.5
        reliability[driver] = len(finished) / len(entries) if entries else 0.5

    return consistency, reliability
