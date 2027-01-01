"""Per-circuit model tuning, and RaceConfigs built from the official calendar for any season.

Tuning used to live in 24 hand-written races/NN_*.py files tied to the 2025
calendar. It now hangs off Jolpica's circuitId, which is stable across seasons,
so a race at Monaco gets Monaco's tuning whatever its round number or event
name ("Spanish Grand Prix" was Barcelona in 2025 and Madrid in 2026).

Circuits not listed here (a new venue) get the defaults and no outline. Add them
to PLACES in utils/circuit_outlines.py too, so the site knows what to call them.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import pandas as pd

from . import sessions
from .predictor import RaceConfig


@dataclass(frozen=True)
class Circuit:
    outline: str = ""             # bacinger/f1-circuits id (see utils/circuit_outlines.py)
    specialist_key: str = ""      # key into season_metrics.TRACK_SPECIALISTS
    quali_weight: float = 0.50
    form_weight: float = 0.50
    max_positions_gained: int = 8
    max_positions_lost: int = 12
    model_type: str = "gbm"


# Keyed by Jolpica circuitId. Values carried over from the 2025 race files.
CIRCUITS: dict[str, Circuit] = {
    "albert_park": Circuit("au-1953", "Albert Park"),
    "shanghai": Circuit("cn-2004", "Shanghai"),
    "suzuka": Circuit("jp-1962", "Suzuka", model_type="xgboost"),
    "bahrain": Circuit("bh-2002", "Bahrain", 0.55, 0.45, 6, 10),
    "jeddah": Circuit("sa-2021"),
    "miami": Circuit("us-2022"),
    "imola": Circuit("it-1953"),
    # Street circuit: qualifying dominates, overtaking is nearly impossible.
    "monaco": Circuit("mc-1929", "Monaco", 0.80, 0.20, 3, 5, "xgboost"),
    "catalunya": Circuit("es-1991"),
    "villeneuve": Circuit("ca-1978", model_type="xgboost"),
    "red_bull_ring": Circuit("at-1969", model_type="xgboost"),
    "silverstone": Circuit("gb-1948"),
    "spa": Circuit("be-1925"),
    "hungaroring": Circuit("hu-1986", "", 0.65, 0.35, 5, 8, "xgboost"),
    "zandvoort": Circuit("nl-1948", "", 0.60, 0.40, 5, 8),
    "monza": Circuit("it-1922", "", 0.45, 0.55, 10, 12),
    "baku": Circuit("az-2016", "", 0.55, 0.45, 7, 10),
    "marina_bay": Circuit("sg-2008", "", 0.70, 0.30, 4, 6),
    "americas": Circuit("us-2012", model_type="xgboost"),
    "rodriguez": Circuit("mx-1962"),
    "interlagos": Circuit("br-1940", "Interlagos", model_type="xgboost"),
    "vegas": Circuit("us-2023"),
    "losail": Circuit("qa-2004", model_type="xgboost"),
    "yas_marina": Circuit("ae-2009"),
    # New for 2026: no tuning history yet, so defaults.
    "madring": Circuit("es-2026"),
    "sepang": Circuit("my-1999"),
    # Back for 2027.
    "portimao": Circuit("pt-2008"),
    "istanbul": Circuit("tr-2005"),
}


def _calendar_row(season: int, round_number: int) -> pd.Series:
    cal = sessions.race_calendar(season)
    rows = cal[cal["round"] == round_number] if not cal.empty else cal
    if rows.empty:
        raise KeyError(f"No round {round_number} in the {season} calendar")
    return rows.iloc[0]


def season_rounds(season: int) -> list[int]:
    """Every round on a season's calendar (empty if it isn't published yet)."""
    cal = sessions.race_calendar(season)
    return sorted(int(r) for r in cal["round"]) if not cal.empty else []


def find_round(season: int, circuit_id: str) -> Optional[int]:
    """The round a circuit hosted in `season`, or None (not on that calendar / calendar unavailable)."""
    try:
        cal = sessions.race_calendar(season)
    except Exception:
        return None
    if cal.empty:
        return None
    hits = cal[cal["circuitId"] == circuit_id]
    return int(hits.iloc[0]["round"]) if not hits.empty else None


def _iso(value) -> str:
    return pd.Timestamp(value).date().isoformat() if pd.notna(value) else ""


def config_for(season: int, round_number: int) -> RaceConfig:
    """RaceConfig for one round, from the calendar plus this circuit's tuning."""
    row = _calendar_row(season, round_number)
    circuit_id = str(row["circuitId"])
    c = CIRCUITS.get(circuit_id, Circuit())
    return RaceConfig(
        season=season,
        round_number=round_number,
        race_name=str(row["raceName"]),
        fastf1_name=str(row["locality"]),
        lat=float(row["lat"]),
        lon=float(row["long"]),
        circuit_id=circuit_id,
        circuit_key=c.specialist_key,
        has_sprint=pd.notna(row.get("sprintDate")),
        quali_weight=c.quali_weight,
        form_weight=c.form_weight,
        max_positions_gained=c.max_positions_gained,
        max_positions_lost=c.max_positions_lost,
        model_type=c.model_type,
        historical_year=season - 1,
        historical_round=find_round(season - 1, circuit_id),
        outline_id=c.outline,
        race_date=_iso(row.get("raceDate")),
    )
