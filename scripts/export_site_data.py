"""Export everything the static website needs for one season.

Runs the backtest once (the model and the "finish where you started" baseline
for every completed race), then writes:

  frontend/public/data/{season}/season.json         landing page: aggregate, every race, driver summaries
  frontend/public/data/{season}/races/R{nn}.json    race page: drivers, grid, model order, result, laps, circuit
                                                    (lap-by-lap positions come from OpenF1; see utils/openf1.py)
  frontend/public/data/{season}/predictions/R{nn}.json  same shape as GET /api/predictions/{season}/{round}
  frontend/public/data/{season}/events.json         same shape as GET /api/events/{season}
  backtest_results/{season}_vs_grid.json            full backtest incl. baseline scores and orders

Usage:
    python scripts/export_site_data.py [--season 2025] [--rounds 1,2,3] [--no-laps]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from statistics import mean

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

import pandas as pd  # noqa: E402

from backend.f1_service import get_events  # noqa: E402
from backend.predictions_service import build_prediction_payload  # noqa: E402
from utils.backtest import SCALAR_COLUMNS, aggregate, backtest_year  # noqa: E402
from utils.circuit_outlines import ATTRIBUTION, outline_for  # noqa: E402
from utils import openf1  # noqa: E402
from utils import sessions  # noqa: E402
from utils.predictor import _enable_fastf1_cache  # noqa: E402
from utils.race_registry import get_config  # noqa: E402

FINISH_CODES = {"R": "DNF", "D": "DSQ", "E": "EXCL", "W": "DNS", "F": "DNQ", "N": "NC"}


def _json_default(o):
    if hasattr(o, "item"):
        return o.item()
    raise TypeError(f"Not JSON serialisable: {type(o)}")


def _write(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False, default=_json_default))


def _int_or_none(value):
    return int(value) if pd.notna(value) else None


def classification(race_results: pd.DataFrame, info: dict | None = None) -> list[dict]:
    """Official race classification with grid slot, status and points for every starter.

    `info` (from OpenF1) supplies team colours, which FastF1 can no longer
    fetch without an F1 TV login.
    """
    info = info or {}
    rows = []
    for _, d in race_results.iterrows():
        code = d.get("Abbreviation")
        if pd.isna(code):
            continue
        classified = str(d.get("ClassifiedPosition") or "").strip()
        colour = str(d.get("TeamColor") or "").strip().lstrip("#")
        colour = f"#{colour}" if len(colour) == 6 else (info.get(code, {}).get("color") or "#8a8a93")
        grid = _int_or_none(d.get("GridPosition"))
        rows.append({
            "code": code,
            "number": str(d.get("DriverNumber") or ""),
            "name": d.get("FullName") or info.get(code, {}).get("name") or code,
            "team": d.get("TeamName") or info.get(code, {}).get("team") or "",
            "color": colour,
            "grid": grid if grid else None,  # 0 = pit-lane start
            "order": _int_or_none(d.get("Position")),
            "finish": classified if classified.isdigit() else FINISH_CODES.get(classified, classified or "NC"),
            "status": d.get("Status") or "",
            "points": float(d.get("Points") or 0),
        })
    rows.sort(key=lambda r: (r["order"] is None, r["order"] or 99))
    return rows


def driver_summaries(races: list[dict]) -> dict:
    """Season stats per driver: real finishes, plus where the model had them."""
    drivers: dict[str, dict] = {}
    for race in races:
        predicted = {code: i + 1 for i, code in enumerate(race["modelOrder"])}
        for row in race["result"]:
            d = drivers.setdefault(row["code"], {
                "name": row["name"], "team": row["team"], "color": row["color"], "number": row["number"], "rounds": [],
            })
            d.update(name=row["name"], team=row["team"], color=row["color"], number=row["number"])
            d["rounds"].append({"round": race["round"], "grid": row["grid"], "finish": row["finish"],
                                "predicted": predicted.get(row["code"]), "points": row["points"]})
    for d in drivers.values():
        finishes = [int(r["finish"]) for r in d["rounds"] if r["finish"].isdigit()]
        pairs = [(r["predicted"], int(r["finish"])) for r in d["rounds"] if r["predicted"] and r["finish"].isdigit()]
        d.update({
            "races": len(d["rounds"]),
            "podiums": sum(p <= 3 for p in finishes),
            "avgFinish": round(mean(finishes), 2) if finishes else None,
            "bestFinish": min(finishes) if finishes else None,
            "notClassified": sum(not r["finish"].isdigit() for r in d["rounds"]),
            "gpPoints": sum(r["points"] for r in d["rounds"]),
            "avgPredicted": round(mean(p for p, _ in pairs), 2) if pairs else None,
            "avgModelError": round(mean(abs(p - f) for p, f in pairs), 2) if pairs else None,
        })
    return drivers


def export(season: int, rounds, with_laps: bool, out_root: Path) -> None:
    _enable_fastf1_cache()
    predictions: dict[int, pd.DataFrame] = {}
    df = backtest_year(season, rounds=rounds, quiet=True, predictions=predictions)
    if df.empty:
        sys.exit("No races scored — nothing to export.")
    agg = aggregate(df)

    events = get_events(season)
    event_by_round = {e["round"]: e for e in events}
    out = out_root / str(season)
    _write(out / "events.json", events)

    races = []
    for row in df.to_dict(orient="records"):
        rnd = int(row["round"])
        config = get_config(rnd)
        event = event_by_round.get(rnd, {})
        print(f"[export] R{rnd:>2} {config.fastf1_name} — classification{' + laps' if with_laps else ''}...")
        _, race_results = sessions.results(season, rnd, "R")
        key = openf1.race_session_key(season, config.fastf1_name)
        result = classification(race_results, openf1.driver_info(key) if key else None)
        race = {
            "season": season,
            "round": rnd,
            "name": config.race_name,
            "short": config.race_name.replace(" Grand Prix", " GP"),
            "locality": event.get("location", ""),
            "countryCode": event.get("country_code", ""),
            "date": event.get("date"),
            "hasSprint": config.has_sprint,
            "model": row["model"],
            "metrics": {
                "rho": round(row["spearman_rho"], 3), "top3": int(row["top3_hit_rate"]),
                "mae": round(row["mae_position"], 2), "wpe": round(row["weighted_position_err"], 2),
                "gridRho": round(row["baseline_spearman_rho"], 3), "gridTop3": int(row["baseline_top3_hit_rate"]),
                "gridMae": round(row["baseline_mae_position"], 2),
            },
            "circuit": outline_for(config.fastf1_name),
            "grid": row["grid_order"],
            "modelOrder": row["predicted_order"],
            "result": result,
        }
        if with_laps:
            race["laps"] = openf1.lap_positions(key) if key else {"total": 0, "positions": {}}
        _write(out / "races" / f"R{rnd:02d}.json", race)
        _write(out / "predictions" / f"R{rnd:02d}.json",
               build_prediction_payload(season, config, predictions[rnd], model=row["model"]))
        races.append(race)

    season_payload = {
        "season": season,
        "aggregate": {
            "rho": round(agg["mean_spearman_rho"], 3), "top3": round(agg["mean_top3_hit_rate"], 3),
            "mae": round(agg["mean_mae_position"], 2), "races": agg["n_races"],
            "top3Total": int(df["top3_hit_rate"].sum()),
            "gridRho": round(agg["baseline_mean_spearman_rho"], 3), "gridTop3": round(agg["baseline_mean_top3_hit_rate"], 3),
            "gridMae": round(agg["baseline_mean_mae_position"], 2), "modelBeatsGrid": agg["races_model_beats_grid"],
        },
        "races": [{k: r[k] for k in ("round", "name", "short", "locality", "countryCode", "date", "hasSprint",
                                     "model", "metrics", "circuit")} for r in races],
        "drivers": driver_summaries(races),
        "sources": ["Model results: this project's backtest (pre-race data only)",
                    "Race results: FastF1 / official timing", ATTRIBUTION],
    }
    _write(out / "season.json", season_payload)

    backtest_path = PROJECT_ROOT / "backtest_results" / f"{season}_vs_grid.json"
    backtest_path.write_text(json.dumps({
        "year": season, "races": df.to_dict(orient="records"), "aggregate": agg,
        "notes": ["baseline_* scores the qualifying order ('finish where you started')",
                  "Weather override used: rain_probability=0, T=22°C, humidity=50%, wind=2m/s"],
    }, indent=1, default=_json_default))

    print("\n" + df[SCALAR_COLUMNS].to_string(index=False, float_format=lambda x: f"{x:.3f}"))
    print(f"\nModel  : rho {agg['mean_spearman_rho']:+.3f}  top3 {agg['mean_top3_hit_rate']:.2f}/3  mae {agg['mean_mae_position']:.2f}")
    print(f"Grid   : rho {agg['baseline_mean_spearman_rho']:+.3f}  top3 {agg['baseline_mean_top3_hit_rate']:.2f}/3  mae {agg['baseline_mean_mae_position']:.2f}")
    print(f"Model beats grid on rho in {agg['races_model_beats_grid']} of {agg['n_races']} races")
    print(f"✅ Wrote {out} and {backtest_path.relative_to(PROJECT_ROOT)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", type=int, default=2025)
    parser.add_argument("--rounds", type=lambda s: [int(x) for x in s.split(",") if x.strip()], default=None)
    parser.add_argument("--no-laps", action="store_true", help="Skip lap-by-lap positions (faster, smaller cache)")
    parser.add_argument("--out", type=Path, default=PROJECT_ROOT / "frontend" / "public" / "data")
    args = parser.parse_args()
    export(args.season, args.rounds, not args.no_laps, args.out)
