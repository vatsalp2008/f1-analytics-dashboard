"""Predict one race: python scripts/predict_race.py --season 2026 --round 6

Uses the live race-day forecast for the circuit (Open-Meteo covers the next
~16 days; further out it falls back to a neutral dry day). Needs qualifying to
have happened. Replaces the old per-race scripts in races/.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from utils.circuits import config_for  # noqa: E402
from utils.predictor import run_prediction  # noqa: E402

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", type=int, required=True)
    parser.add_argument("--round", type=int, required=True)
    parser.add_argument("--model", choices=("gbm", "xgboost"), help="override the circuit's model choice")
    args = parser.parse_args()
    if run_prediction(config_for(args.season, args.round), model_override=args.model) is None:
        sys.exit(1)
