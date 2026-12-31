"""Race configs by season and round.

Thin wrapper kept for older callers: configs are built from the official
calendar plus per-circuit tuning in utils/circuits.py.
"""
from __future__ import annotations

from .circuits import config_for, season_rounds
from .predictor import RaceConfig


def get_config(round_number: int, season: int = 2025) -> RaceConfig:
    return config_for(season, round_number)


__all__ = ["get_config", "season_rounds", "config_for"]
