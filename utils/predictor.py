"""Shared race-prediction pipeline. Each race file builds a RaceConfig and calls run_prediction."""
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import fastf1
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.impute import SimpleImputer
from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import train_test_split

from . import openf1, sessions
from .sessions import RESULTS_ONLY  # noqa: F401  (re-exported for callers)
from .weather import fetch_race_day_weather
from .season_metrics import TRACK_SPECIALISTS, calculate_consistency_and_reliability


PROJECT_ROOT = Path(__file__).resolve().parents[1]
CACHE_DIR = PROJECT_ROOT / "data" / "cache" / "f1_cache"

# The model only needs classified results; sessions.RESULTS_ONLY skips laps,
# car telemetry (~100+ MB per race), weather and messages.
LAPS_ONLY = dict(laps=True, telemetry=False, weather=False, messages=False)

POINTS = {1: 25, 2: 18, 3: 15, 4: 12, 5: 10, 6: 8, 7: 6, 8: 4, 9: 2, 10: 1}
SPRINT_POINTS = {1: 8, 2: 7, 3: 6, 4: 5, 5: 4, 6: 3, 7: 2, 8: 1}


def is_classified(row) -> bool:
    """True if the driver was officially classified (ClassifiedPosition is a number).

    Retirements, disqualifications and non-starters get a letter (R, D, W…).
    Their `Position` is still a running-order number, so it can't tell a
    classified P19 from a retirement: in a 22-car field it often doesn't.
    """
    return str(row.get("ClassifiedPosition", "")).strip().isdigit()


def finishing_positions(results: pd.DataFrame) -> tuple[dict[str, int], set[str]]:
    """({driver: finishing order}, {drivers not classified}) for one race session."""
    positions: dict[str, int] = {}
    not_classified: set[str] = set()
    field = len(results)
    for _, d in results.iterrows():
        code = d.get("Abbreviation")
        if pd.isna(code):
            continue
        pos = d.get("Position")
        positions[code] = int(pos) if pd.notna(pos) and pos != "" else field
        if not is_classified(d):
            not_classified.add(code)
    return positions, not_classified


@dataclass
class RaceConfig:
    """Per-race configuration. Defaults match a typical permanent-circuit GP."""
    round_number: int            # round in its season
    race_name: str               # display name e.g. "Australian Grand Prix"
    fastf1_name: str             # place name, for logs (e.g. "Melbourne")
    lat: float
    lon: float
    circuit_key: str = ""        # key into TRACK_SPECIALISTS; "" if no entry yet
    has_sprint: bool = False
    quali_weight: float = 0.50   # weight on qualifying-position adjustment
    form_weight: float = 0.50    # weight on recent-form adjustment
    max_positions_gained: int = 8
    max_positions_lost: int = 12
    model_type: str = "gbm"      # "gbm" or "xgboost"
    historical_year: int = 2024  # year for sector-time training data
    season: int = 2025
    circuit_id: str = ""         # Jolpica circuitId, e.g. "monaco"
    historical_round: Optional[int] = None  # same circuit's round in historical_year (None: not raced there)
    outline_id: str = ""         # bacinger/f1-circuits id for the site's track outline
    race_date: str = ""          # ISO date of the Grand Prix (weather forecast target)


# ─── FastF1 cache ──────────────────────────────────────────────────────────────

def _enable_fastf1_cache():
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    fastf1.Cache.enable_cache(str(CACHE_DIR))


# ─── Data fetching ─────────────────────────────────────────────────────────────

def fetch_completed_races(up_to_round: int, season: int = 2025) -> dict:
    """Fetch the season's races from round 1 to (up_to_round - 1).

    Results come from FastF1 (Ergast/Jolpica backend), loaded once per process
    via utils.sessions to stay under FastF1's 500-requests-per-hour limit.
    """
    if up_to_round <= 1:
        # Round 1: nothing to fetch
        return {"season_results": {}, "sprint_results": {}, "driver_standings": {}, "not_classified": {}}

    print(f"🔄 Fetching races 1..{up_to_round - 1}")
    season_results = {}
    sprint_results = {}
    not_classified = {}

    for race_num in range(1, up_to_round):
        try:
            event, race_results = sessions.results(season, race_num, "R")
            race_name = f"R{race_num:02d} {event.EventName.replace(' Grand Prix', '')}"
            season_results[race_name], not_classified[race_name] = finishing_positions(race_results)
            print(f"  ✅ R{race_num}: {race_name}")

            try:
                _, sprint_results_df = sessions.results(season, race_num, "Sprint")
                s_results = {}
                for _, d in sprint_results_df.iterrows():
                    if pd.notna(d.get("Abbreviation")) and pd.notna(d.get("Position")):
                        s_results[d["Abbreviation"]] = int(d["Position"])
                if s_results:
                    sprint_results[f"{race_name}_Sprint"] = s_results
                    print(f"     🏃 Sprint included")
            except Exception:
                pass
        except Exception as exc:
            print(f"  ⚠️ R{race_num}: {str(exc)[:60]}")

    standings = {}
    for results in season_results.values():
        for d, p in results.items():
            standings[d] = standings.get(d, 0) + POINTS.get(p, 0)
    for results in sprint_results.values():
        for d, p in results.items():
            standings[d] = standings.get(d, 0) + SPRINT_POINTS.get(p, 0)

    print(f"✅ Loaded {len(season_results)} races + {len(sprint_results)} sprints")
    return {
        "season_results": season_results,
        "sprint_results": sprint_results,
        "driver_standings": standings,
        "not_classified": not_classified,
    }


def fetch_qualifying(config: RaceConfig) -> Optional[pd.DataFrame]:
    """Pull actual qualifying via FastF1. Returns None if unavailable."""
    try:
        _, quali = sessions.results(config.season, config.round_number, "Q")
        rows = []
        for _, r in quali.iterrows():
            if pd.isna(r.get("Abbreviation")):
                continue
            t = None
            for col in ("Q3", "Q2", "Q1"):
                v = r.get(col)
                if pd.notna(v):
                    t = v.total_seconds()
                    break
            rows.append({
                "Driver": r["Abbreviation"],
                "DriverFullName": r.get("FullName", r["Abbreviation"]),
                "QualifyingTime": t,
                "QualifyingPosition": int(r["Position"]) if pd.notna(r.get("Position")) else len(rows) + 1,
            })
        if not rows:
            return None
        rows += missing_qualifiers(config, rows)
        df = pd.DataFrame(rows).sort_values("QualifyingPosition").reset_index(drop=True)
        print(f"  ✅ Qualifying: {len(df)} drivers")
        return df
    except Exception as exc:
        print(f"  ⚠️ Qualifying fetch failed: {str(exc)[:60]}")
        return None


def missing_qualifiers(config: RaceConfig, rows: list[dict]) -> list[dict]:
    """Entrants with no qualifying result (crashed out, no time set), placed at the back of the grid.

    Jolpica lists only drivers who set a time (2026 Australia: 19 of 22, with
    Verstappen then finishing P6), so the entry list comes from OpenF1's
    qualifying session, known before the race.
    """
    try:
        key = openf1.qualifying_session_key(config.season, config.round_number)
        entry_list = openf1.driver_info(key) if key else {}
    except Exception as exc:
        print(f"  ⚠️ OpenF1 entry list unavailable: {str(exc)[:60]}")
        return []
    have = {r["Driver"] for r in rows}
    times = [r["QualifyingTime"] for r in rows if r["QualifyingTime"] is not None]
    slowest = max(times) if times else None
    extra = []
    for code in sorted(c for c in entry_list if c not in have):
        extra.append({
            "Driver": code,
            "DriverFullName": entry_list[code].get("name") or code,
            "QualifyingTime": slowest + 1.0 + 0.1 * len(extra) if slowest else None,
            "QualifyingPosition": len(rows) + len(extra) + 1,
        })
    if extra:
        print(f"  ➕ No qualifying time, starting at the back: {', '.join(r['Driver'] for r in extra)}")
    return extra


def fetch_sprint_for_round(config: RaceConfig) -> dict:
    """Pull this round's sprint result if applicable."""
    if not config.has_sprint:
        return {}
    try:
        _, sprint = sessions.results(config.season, config.round_number, "Sprint")
        results = {}
        for _, d in sprint.iterrows():
            if pd.notna(d.get("Abbreviation")) and pd.notna(d.get("Position")):
                results[d["Abbreviation"]] = int(d["Position"])
        return results
    except Exception:
        return {}


def fetch_historical_lap_times(config: RaceConfig) -> Optional[pd.Series]:
    """Average lap times per driver from a previous-year race at this circuit.

    Used as the regression target when training the per-race model.
    Lap data comes from OpenF1 (F1's own timing archive now needs an F1 TV
    login, see utils/openf1.py); FastF1 is the fallback for warm caches.
    """
    target = config.historical_round or config.fastf1_name
    if config.circuit_id and config.historical_round is None:
        print(f"  ℹ️ No {config.historical_year} race at this circuit")
        return None
    try:
        key = openf1.race_session_key(config.historical_year, target)
        if key is not None:
            means = openf1.mean_lap_times(key)
            if not means.empty:
                return means
    except Exception as exc:
        print(f"  ⚠️ OpenF1 {config.historical_year} lap fetch failed: {str(exc)[:60]}")
    try:
        session = fastf1.get_session(config.historical_year, target, "R")
        session.load(**LAPS_ONLY)
        laps = session.laps[["Driver", "LapTime"]].copy().dropna()
        if laps.empty:
            return None
        laps["LapTime_s"] = laps["LapTime"].dt.total_seconds()
        return laps.groupby("Driver")["LapTime_s"].mean()
    except Exception as exc:
        print(f"  ⚠️ {config.historical_year} historical fetch failed: {str(exc)[:50]}")
        return None


# ─── Metrics ───────────────────────────────────────────────────────────────────

def compute_season_metrics(season_results: dict, sprint_results: dict, not_classified: Optional[dict] = None) -> dict:
    """Compute season_average / recent_form / sprint_average / momentum / consistency / reliability.

    `not_classified` ({race: {driver, ...}}) marks retirements and DSQs for the
    reliability score; recent form is scored against the actual field size.
    """
    if not season_results:
        return {k: {} for k in (
            "season_average", "recent_form", "sprint_average",
            "momentum", "consistency", "reliability",
        )}

    driver_positions = {}
    for results in season_results.values():
        for d, p in results.items():
            driver_positions.setdefault(d, []).append(p)
    season_average = {d: float(np.mean(p)) for d, p in driver_positions.items()}

    races = list(season_results.keys())
    field = max(len(r) for r in season_results.values())
    recent = races[-5:]
    weights = np.exp(np.linspace(0, 1, len(recent)))
    weights /= weights.sum()

    recent_form = {}
    for d in set().union(*(set(season_results[r].keys()) for r in recent)):
        positions, w = [], []
        for i, r in enumerate(recent):
            if d in season_results[r]:
                positions.append(season_results[r][d])
                w.append(weights[i])
        if positions:
            recent_form[d] = field + 1 - float(np.average(positions, weights=w))

    sprint_perf = {}
    for results in sprint_results.values():
        for d, p in results.items():
            sprint_perf.setdefault(d, []).append(p)
    sprint_average = {d: float(np.mean(p)) for d, p in sprint_perf.items()}

    last_6 = races[-6:]
    momentum = {}
    for d in set().union(*(set(season_results[r].keys()) for r in last_6)):
        positions = [season_results[r][d] for r in last_6 if d in season_results[r]]
        if len(positions) >= 3:
            x = np.arange(len(positions))
            momentum[d] = float(-np.polyfit(x, positions, 1)[0] * 3)
        else:
            momentum[d] = 0.0

    consistency, reliability = calculate_consistency_and_reliability(season_results, not_classified)

    return {
        "season_average": season_average,
        "recent_form": recent_form,
        "sprint_average": sprint_average,
        "momentum": momentum,
        "consistency": consistency,
        "reliability": reliability,
    }


# ─── Main pipeline ─────────────────────────────────────────────────────────────

def run_prediction(
    config: RaceConfig,
    weather_override: Optional[dict] = None,
    model_override: Optional[str] = None,
):
    """Run the full pipeline for one race.

    `weather_override` lets callers skip the live Open-Meteo fetch (useful for
    backtests on past races, where the forecast window doesn't apply). Pass a
    dict with the same keys `fetch_race_day_weather` returns:
    {rain_probability, temperature, humidity, wind_speed}.

    `model_override` ("gbm" or "xgboost") forces the regression model
    regardless of what the config specifies. Used by the model-sweep backtest.
    """
    print(f"\n🏁 {config.season} {config.race_name.upper()} 🏁")
    print("=" * 70)
    print(f"Round {config.round_number}" + ("  🏃 Sprint weekend" if config.has_sprint else ""))
    print("=" * 70)

    _enable_fastf1_cache()

    print(f"\n📡 Loading {config.season} season data...")
    season_data = fetch_completed_races(config.round_number, config.season)
    season_results = season_data["season_results"]
    sprint_results = season_data["sprint_results"]
    standings = season_data["driver_standings"]

    print("\n📊 Computing season metrics...")
    metrics = compute_season_metrics(season_results, sprint_results, season_data["not_classified"])
    if standings:
        leader, pts = max(standings.items(), key=lambda x: x[1])
        print(f"  Championship leader: {leader} ({pts} pts)")

    if weather_override is not None:
        weather = weather_override
        print(f"\n🌤️ Weather override (backtest): {weather['temperature']:.1f}°C, rain {weather['rain_probability']*100:.0f}%")
    else:
        print("\n🌤️ Fetching weather forecast...")
        weather = fetch_race_day_weather(lat=config.lat, lon=config.lon, race_date=config.race_date or None)
        print(f"  Temperature: {weather['temperature']:.1f}°C  |  Rain: {weather['rain_probability']*100:.0f}%")

    print("\n🏎️ Fetching qualifying...")
    qualifying = fetch_qualifying(config)
    if qualifying is None or qualifying.empty:
        print("⚠️ No qualifying available — cannot run prediction.")
        return None

    sprint_pos = fetch_sprint_for_round(config)
    if sprint_pos:
        print(f"  ✅ Sprint: {len(sprint_pos)} drivers")

    print(f"\n📚 Loading {config.historical_year} {config.fastf1_name} for training target...")
    historical_laps = fetch_historical_lap_times(config)

    # ── Feature engineering ─────────────────────────────────────────────────
    specialists = TRACK_SPECIALISTS.get(config.circuit_key, {})
    # Defaults for drivers with no history yet, scaled to the field (20 cars in 2025, 22 from 2026).
    field = len(qualifying)

    qualifying["SeasonAverage"] = qualifying["Driver"].map(metrics["season_average"]).fillna(0.75 * field)
    qualifying["RecentForm"] = qualifying["Driver"].map(metrics["recent_form"]).fillna(field / 2)
    qualifying["SprintAverage"] = qualifying["Driver"].map(metrics["sprint_average"]).fillna(0.75 * field)
    qualifying["SprintPosition"] = qualifying["Driver"].map(sprint_pos).fillna(field)
    qualifying["Momentum"] = qualifying["Driver"].map(metrics["momentum"]).fillna(0)
    qualifying["Consistency"] = qualifying["Driver"].map(metrics["consistency"]).fillna(0.5)
    qualifying["Reliability"] = qualifying["Driver"].map(metrics["reliability"]).fillna(0.5)
    qualifying["ChampionshipPoints"] = qualifying["Driver"].map(standings).fillna(0)
    qualifying["CircuitSpecialist"] = qualifying["Driver"].map(specialists).fillna(1.0)
    qualifying["RainProbability"] = weather["rain_probability"]
    qualifying["Temperature"] = weather["temperature"] / 30
    qualifying["Humidity"] = weather["humidity"] / 100
    qualifying["WindSpeed"] = weather["wind_speed"] / 10
    qualifying["StartingPositionAdvantage"] = 1 / (qualifying["QualifyingPosition"] ** 0.5)

    # Some sessions have no published lap times at all (e.g. Jolpica's 2025 Miami
    # qualifying). An all-NaN column would be dropped by the imputer and break
    # the feature list, so stand in a proxy that preserves the grid order —
    # tree models only use the ordering, not the absolute seconds.
    if qualifying["QualifyingTime"].isna().all():
        print("  ⚠️ No qualifying lap times published; using grid order as a stand-in")
        qualifying["QualifyingTime"] = 90.0 + (qualifying["QualifyingPosition"] - 1) * 0.15

    feature_columns = [
        "QualifyingTime", "QualifyingPosition",
        "SeasonAverage", "RecentForm", "SprintAverage", "SprintPosition",
        "Momentum", "Consistency", "Reliability",
        "ChampionshipPoints", "CircuitSpecialist", "StartingPositionAdvantage",
        "RainProbability", "Temperature", "Humidity", "WindSpeed",
    ]
    X = qualifying[feature_columns].copy()

    # Training target — historical lap times if available, else synthetic from qualifying
    if historical_laps is not None and not historical_laps.empty:
        median_lap = float(historical_laps.median())
        y = pd.Series(
            [historical_laps.get(d, median_lap + (qp - 1) * 0.15)
             for d, qp in zip(qualifying["Driver"], qualifying["QualifyingPosition"])],
            index=qualifying.index,
        )
    else:
        valid_q = qualifying["QualifyingTime"].dropna()
        base = float(valid_q.median()) if not valid_q.empty else 90.0
        y = pd.Series(
            [base + (qp - 1) * 0.15 for qp in qualifying["QualifyingPosition"]],
            index=qualifying.index,
        )

    imputer = SimpleImputer(strategy="median")
    X_imputed = imputer.fit_transform(X)

    if len(X_imputed) >= 4:
        X_train, X_test, y_train, y_test = train_test_split(X_imputed, y, test_size=0.25, random_state=42)
    else:
        X_train, X_test, y_train, y_test = X_imputed, X_imputed, y, y

    active_model = model_override or config.model_type
    if active_model == "xgboost":
        try:
            import xgboost as xgb
            model = xgb.XGBRegressor(
                n_estimators=300, max_depth=4, learning_rate=0.04,
                subsample=0.75, colsample_bytree=0.75,
                reg_alpha=0.1, reg_lambda=1.0,
                random_state=42, n_jobs=-1, verbosity=0,
            )
        except ImportError:
            print("  ⚠️ XGBoost unavailable, using GBM")
            model = GradientBoostingRegressor(n_estimators=200, max_depth=4, learning_rate=0.04, random_state=42)
    else:
        model = GradientBoostingRegressor(n_estimators=200, max_depth=4, learning_rate=0.04, random_state=42)

    model.fit(X_train, y_train)
    qualifying["PredictedRaceTime"] = model.predict(X_imputed)

    # ── Per-race adjustments ────────────────────────────────────────────────
    for idx, row in qualifying.iterrows():
        base_time = qualifying.loc[idx, "PredictedRaceTime"]
        quali_adj = (row["QualifyingPosition"] - 10) * 0.15 * config.quali_weight
        form_adj = (10 - row["RecentForm"]) * 0.08 * config.form_weight
        qualifying.loc[idx, "PredictedRaceTime"] = base_time + quali_adj + form_adj
        if row["Momentum"] > 3:
            qualifying.loc[idx, "PredictedRaceTime"] *= 0.995
        elif row["Momentum"] < -3:
            qualifying.loc[idx, "PredictedRaceTime"] *= 1.005

    final = qualifying.sort_values("PredictedRaceTime").reset_index(drop=True)
    for i, row in final.iterrows():
        change = row["QualifyingPosition"] - (i + 1)
        if change > config.max_positions_gained:
            final.loc[i, "PredictedRaceTime"] += (change - config.max_positions_gained) * 0.3
        elif change < -config.max_positions_lost:
            final.loc[i, "PredictedRaceTime"] -= (abs(change) - config.max_positions_lost) * 0.3
    final = final.sort_values("PredictedRaceTime").reset_index(drop=True)

    # ── Output ──────────────────────────────────────────────────────────────
    print("\n📋 PREDICTED RACE ORDER:")
    print("-" * 80)
    print(f"{'Pos':<4} {'Driver':<8} {'Name':<22} {'Grid':<6} {'Δ':<5} {'Form':>6}")
    for i in range(len(final)):
        r = final.iloc[i]
        change = int(r["QualifyingPosition"] - (i + 1))
        sym = f"↑{change}" if change > 0 else f"↓{abs(change)}" if change < 0 else "→"
        name = str(r.get("DriverFullName", ""))[:20]
        print(f"P{i+1:<3} {r['Driver']:<8} {name:<22} P{int(r['QualifyingPosition']):<5} {sym:<5} {r['RecentForm']:6.1f}")

    if len(final) >= 3:
        print("\n🏆 PREDICTED PODIUM:")
        for medal, i in zip(("🥇", "🥈", "🥉"), range(3)):
            r = final.iloc[i]
            print(f"  {medal} {r['Driver']:<5} {r.get('DriverFullName', '')}")

    if len(X_test) > 0:
        mae = mean_absolute_error(y_test, model.predict(X_test))
        print(f"\n📊 Model MAE: {mae:.3f}s  ({active_model.upper()}, {len(feature_columns)} features)")

    importance = pd.DataFrame({
        "Feature": feature_columns,
        "Importance": model.feature_importances_,
    }).sort_values("Importance", ascending=False)
    print("\n📈 Top 5 features:")
    for _, row in importance.head(5).iterrows():
        print(f"  {row['Feature']:<28} {row['Importance']:.3f}")

    print("\n" + "=" * 70)
    print(f"✅ {config.race_name.upper()} PREDICTION COMPLETE")
    print("=" * 70)
    return final
