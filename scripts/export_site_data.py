"""Export everything the static website needs, for any season.

Completed races are backtested (the model and the "finish where you started"
baseline, using pre-race information only). Races whose qualifying has run but
whose result hasn't are predicted with the live race-day forecast and published
as "predicted"; when their result arrives, that published call is scored as is.
During the season scripts/race_weekend.py does all this by itself, with the same functions.

Writes, under frontend/public/data/:

  seasons.json                      every exported season, the default one, and the next predicted race
  calendar.json                     the season under way or next up: every session with its start time
  circuits.json                     every circuit raced on or coming up: names, location, outline
  {season}/season.json              every calendar round, each driver's season so far, sprint results, model scores
  {season}/standings.json           both championship tables after the latest round
  {season}/races/R{nn}.json         race page: grid, model order, result (or entrants), laps, circuit,
                                    qualifying stats, sprint result
  {season}/predictions/R{nn}.json   same shape as GET /api/predictions/{season}/{round}
  {season}/events.json              same shape as GET /api/events/{season}
and backtest_results/{season}_vs_grid.json (full scores incl. baseline and orders).

Usage:
    python scripts/export_site_data.py --season 2026            # every completed round + any upcoming prediction
    python scripts/export_site_data.py --season 2026 --rounds 3,4
    python scripts/export_site_data.py --season 2026 --extras    # everything except the model: qualifying stats, sprints, tables, calendar
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, time as dtime, timedelta, timezone
from pathlib import Path
from statistics import mean, median_low

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

import pandas as pd  # noqa: E402

from backend.f1_service import get_events  # noqa: E402
from backend.predictions_service import build_prediction_payload  # noqa: E402
from utils import openf1, season_extras, sessions  # noqa: E402
from utils.backtest import SCALAR_COLUMNS, aggregate, backtest_year, fetch_actual_result, score  # noqa: E402
from utils.circuit_outlines import ATTRIBUTION, PLACES, circuit_card, outline_for  # noqa: E402
from utils.circuits import CIRCUITS, config_for, season_rounds  # noqa: E402
from utils.predictor import _enable_fastf1_cache, run_prediction  # noqa: E402
from utils.replay import lap_chart  # noqa: E402
from utils.weather import fetch_race_day_weather  # noqa: E402

DATA_ROOT = PROJECT_ROOT / "frontend" / "public" / "data"
FINISH_CODES = {"R": "DNF", "D": "DSQ", "E": "EXCL", "W": "DNS", "F": "DNQ", "N": "NC"}
GREY = "#8a8a93"
# Where drivers had finished before they were disqualified, with everyone's time penalties added. The laps
# can't say: they only know who crossed the line when. From the race reports on formula1.com and the-race.com.
BEFORE_DISQUALIFICATION = {
    (2025, 2): {"LEC": 5, "HAM": 6, "GAS": 11},
    (2025, 4): {"HUL": 13},
    (2025, 22): {"NOR": 2, "PIA": 4},
}


def now() -> datetime:
    """The time, asked in one place so that a race weekend can be rehearsed."""
    return datetime.now(timezone.utc)


def _json_default(o):
    if hasattr(o, "item"):
        return o.item()
    raise TypeError(f"Not JSON serialisable: {type(o)}")


def _write(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False, default=_json_default))


def _read(path: Path):
    return json.loads(path.read_text()) if path.exists() else None


def race_file(out: Path, rnd: int) -> Path:
    return out / "races" / f"R{rnd:02d}.json"


def _int_or_none(value):
    return int(value) if pd.notna(value) else None


def _colour(d, info: dict) -> str:
    colour = str(d.get("TeamColor") or "").strip().lstrip("#")
    if len(colour) == 6:
        return f"#{colour}"
    return info.get(d.get("Abbreviation"), {}).get("color") or GREY


def classification(race_results: pd.DataFrame, info: dict | None = None) -> list[dict]:
    """Official race classification with grid slot, status and points for every starter.

    `info` ({code: {color, team, name}}) fills team colours, which FastF1 can no
    longer fetch without an F1 TV login: OpenF1 first, else earlier races.
    """
    info = info or {}
    rows = []
    for _, d in race_results.iterrows():
        code = d.get("Abbreviation")
        if pd.isna(code):
            continue
        classified = str(d.get("ClassifiedPosition") or "").strip()
        rows.append({
            "code": code,
            "number": str(d.get("DriverNumber") or ""),
            "name": d.get("FullName") or info.get(code, {}).get("name") or code,
            "team": d.get("TeamName") or info.get(code, {}).get("team") or "",
            "color": _colour(d, info),
            "grid": season_extras.grid_slot(_int_or_none(d.get("GridPosition")), len(race_results)),
            "order": _int_or_none(d.get("Position")),
            "finish": classified if classified.isdigit() else FINISH_CODES.get(classified, classified or "NC"),
            "status": d.get("Status") or "",
            "points": float(d.get("Points") or 0),
        })
    rows.sort(key=lambda r: (r["order"] is None, r["order"] or 99))
    return rows


def entrants(prediction: pd.DataFrame, quali_results: pd.DataFrame, info: dict | None = None) -> list[dict]:
    """Driver details for a race that hasn't run yet, in qualifying order (incl. drivers with no time)."""
    info = info or {}
    quali = {d.get("Abbreviation"): d for _, d in quali_results.iterrows()}
    # Someone who set no time is only in OpenF1's list, which has other names for some teams: their team-mate's row has the official one
    official = {info[code]["team"]: d.get("TeamName") for code, d in quali.items() if code in info and d.get("TeamName")}
    rows = []
    for _, p in prediction.sort_values("QualifyingPosition", kind="stable").iterrows():
        code = p["Driver"]
        d = quali.get(code, {})
        team = info.get(code, {}).get("team") or ""
        rows.append({
            "code": code,
            "number": str(d.get("DriverNumber") or ""),
            "name": d.get("FullName") or info.get(code, {}).get("name") or p.get("DriverFullName") or code,
            "team": d.get("TeamName") or official.get(team, team),
            "color": _colour(d, info) if len(d) else (info.get(code, {}).get("color") or GREY),
        })
    return rows


def place_lost(race: dict, row: dict) -> int:
    """The place that someone who isn't in the result had before, for the title calculator to put them back in.

    Their last lap is no guide, because most fall back before they stop: it's the middle of their last five,
    or where they started if they never did three. Someone who was disqualified had finished.
    """
    driven = [p for p in (race.get("laps") or {}).get("positions", {}).get(row["code"]) or [] if p]
    if row["finish"] == "DSQ" and driven:
        return BEFORE_DISQUALIFICATION.get((race.get("season"), race["round"]), {}).get(row["code"], driven[-1])
    if len(driven) >= 3:
        return median_low(driven[-5:])
    return row.get("grid") or len(race["result"])  # no grid slot: they started from the pit lane


def driver_summaries(races: list[dict]) -> dict:
    """Season stats per driver from completed races: real finishes, plus where the model had them."""
    drivers: dict[str, dict] = {}
    for race in races:
        if race.get("status", "completed") != "completed":
            continue
        predicted = {code: i + 1 for i, code in enumerate(race["modelOrder"])}
        # Until the qualifying stats are in, the order the prediction was made from says who qualified where
        quali = race.get("quali") or {code: {"pos": i + 1} for i, code in enumerate(race["grid"])}
        for row in race["result"]:
            d = drivers.setdefault(row["code"], {
                "name": row["name"], "team": row["team"], "color": row["color"], "number": row["number"], "rounds": [],
            })
            d.update(name=row["name"], team=row["team"], color=row["color"], number=row["number"])
            d["rounds"].append({"round": race["round"], "team": row["team"], "quali": quali.get(row["code"], {}).get("pos"),
                                "grid": row["grid"], "finish": row["finish"],
                                "predicted": predicted.get(row["code"]), "points": row["points"],
                                **({} if row["finish"].isdigit() else {"was": place_lost(race, row)})})
    for d in drivers.values():
        for r in d["rounds"]:
            if r["team"] == d["team"]:
                del r["team"]  # only worth saying when they drove for someone else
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


def sprint_results(races: list[dict]) -> dict[int, dict]:
    """{round: {order, points, out}} for the sprints: the codes from first to last, what each place scored, and who isn't in it.

    With the Grand Prix points in `drivers` they make up the championship. There are no laps of a sprint, so those
    who stopped are put back where they started.
    """
    sprints = {}
    for race in races:
        rows = race.get("sprint")
        if not rows:
            continue
        order = sorted((r for r in rows if r["finish"].isdigit()), key=lambda r: int(r["finish"]))
        sprints[race["round"]] = {
            "order": [r["code"] for r in order], "points": [r["points"] for r in order if r["points"]],
            "out": [{"code": r["code"], "finish": r["finish"], "was": r["grid"] or len(rows)} for r in rows if not r["finish"].isdigit()],
        }
    return sprints


def season_aggregate(races: list[dict]) -> dict | None:
    done = [r for r in races if r.get("status", "completed") == "completed" and r.get("metrics")]
    if not done:
        return None
    m = [r["metrics"] for r in done]
    avg = lambda k, n=3: round(mean(x[k] for x in m), n)  # noqa: E731
    return {
        "rho": avg("rho"), "top3": avg("top3"), "mae": avg("mae", 2), "races": len(done),
        "top3Total": sum(x["top3"] for x in m),
        "gridRho": avg("gridRho"), "gridTop3": avg("gridTop3"), "gridMae": avg("gridMae", 2),
        "modelBeatsGrid": sum(x["rho"] > x["gridRho"] for x in m),
    }


# ─── building race files ───────────────────────────────────────────────────────

def _metrics(s: dict, base: dict) -> dict:
    return {
        "rho": round(s["spearman_rho"], 3), "top3": int(s["top3_hit_rate"]),
        "mae": round(s["mae_position"], 2), "wpe": round(s["weighted_position_err"], 2),
        "gridRho": round(base["spearman_rho"], 3), "gridTop3": int(base["top3_hit_rate"]),
        "gridMae": round(base["mae_position"], 2),
    }


def _known_colours(out: Path) -> dict:
    """{code: {color, team, name}} from races already exported this season (latest wins)."""
    info: dict[str, dict] = {}
    for path in sorted((out / "races").glob("R*.json")):
        race = _read(path) or {}
        for row in race.get("result") or race.get("entrants") or []:
            if row.get("color") and row["color"] != GREY:
                info[row["code"]] = {"color": row["color"], "team": row["team"], "name": row["name"]}
    return info


def _race_shell(season: int, config, event: dict) -> dict:
    return {
        "season": season,
        "round": config.round_number,
        "name": config.race_name,
        "short": config.race_name.replace(" Grand Prix", " GP"),
        "locality": event.get("location") or config.fastf1_name,
        "countryCode": event.get("country_code", ""),
        "date": event.get("date") or config.race_date,
        "hasSprint": config.has_sprint,
        "circuitId": config.circuit_id,
        "circuit": outline_for(config.outline_id),
    }


def completed_race(season: int, config, event: dict, model: str, model_order: list, grid: list,
                   metrics: dict, with_laps: bool, out: Path, live: bool = False) -> dict:
    """A finished race's file. What's in it already and can't be had at the moment stays as it was."""
    race_results = sessions.results(season, config.round_number, "R")
    saved = _read(race_file(out, config.round_number)) or {}
    replayed = _read(out.parent / "replay" / str(season) / f"R{config.round_number:02d}.json")
    info, laps = _known_colours(out), saved.get("laps") or {"total": 0, "positions": {}}
    if replayed:  # its lap clock is corrected for late timing messages, so its chart is better than OpenF1's own laps
        laps = lap_chart(replayed)
    try:
        key = openf1.race_session_key(season, config.round_number)
        info |= openf1.driver_info(key) if key else {}
        if with_laps and key and not replayed and (chart := openf1.lap_positions(key))["total"]:
            laps = chart
    except Exception as exc:
        print(f"  ⚠️ R{config.round_number}: nothing new from OpenF1 ({str(exc)[:80]})")
    return {**_race_shell(season, config, event), "status": "completed", "predictedLive": live, "model": model,
            "metrics": metrics, "grid": grid, "modelOrder": model_order, "result": classification(race_results, info),
            **({"laps": laps} if with_laps else {}), **{part: saved[part] for part in ("quali", "sprint") if part in saved}}


def export_completed(season: int, rounds: list[int], with_laps: bool, out: Path, events: dict) -> list[dict]:
    """Backtest rounds that have results. A round already published live keeps its published call."""
    rows, fresh = [], []
    for r in rounds:
        existing = _read(race_file(out, r))
        if existing and existing.get("predictedLive"):
            rows.append(rescore(season, existing, with_laps, out, events))
        else:
            fresh.append(r)
    if fresh:
        predictions: dict[int, pd.DataFrame] = {}
        df = backtest_year(season, rounds=fresh, quiet=True, predictions=predictions)
        for row in df.to_dict(orient="records"):
            rnd = int(row["round"])
            config = config_for(season, rnd)
            print(f"[export] R{rnd:>2} {config.race_name} — classification{' + laps' if with_laps else ''}")
            base = {k[len("baseline_"):]: v for k, v in row.items() if k.startswith("baseline_")}
            race = completed_race(season, config, events.get(rnd, {}), row["model"], row["predicted_order"],
                                  row["grid_order"], _metrics(row, base), with_laps, out)
            _write(race_file(out, rnd), race)
            _write(out / "predictions" / f"R{rnd:02d}.json",
                   build_prediction_payload(season, config, predictions[rnd], model=row["model"]))
            rows.append(row)
    return rows


def rescore(season: int, existing: dict, with_laps: bool, out: Path, events: dict) -> dict:
    """Score the order that a race file has from the model, exactly as it was published."""
    rnd = existing["round"]
    config = config_for(season, rnd)
    actual = fetch_actual_result(season, rnd)
    s = score(pd.DataFrame({"Driver": existing["modelOrder"]}), actual)
    base = score(pd.DataFrame({"Driver": existing["grid"]}), actual)
    print(f"[export] R{rnd:>2} {config.race_name} — the result, and how the published prediction did")
    race = completed_race(season, config, events.get(rnd, {}), existing["model"], existing["modelOrder"],
                          existing["grid"], _metrics(s, base), with_laps, out, live=existing["predictedLive"])
    _write(race_file(out, rnd), race)
    return {**s, **{f"baseline_{k}": v for k, v in base.items() if k != "n_drivers"}, "round": rnd,
            "race": config.race_name, "model": existing["model"], "predicted_order": existing["modelOrder"],
            "grid_order": existing["grid"], "actual": actual}


def _quali_info(season: int, rnd: int) -> dict:
    try:
        key = openf1.qualifying_session_key(season, rnd)
        return openf1.driver_info(key) if key else {}
    except Exception:
        return {}


def gather(config) -> None:
    """Raises if anything that the model's call rests on can't be had. The model itself goes on without: it would leave
    out the drivers who set no time, for one, if OpenF1 doesn't say who else is in the race.
    """
    for rnd, start in race_starts(config.season).items():
        if rnd < config.round_number and not has_result(config.season, rnd) and now() - start < timedelta(days=7):
            raise LookupError(f"R{rnd} has no result yet")  # after a week without one it was cancelled
    if config.has_sprint:
        sessions.results(config.season, config.round_number, "Sprint")
    quali = openf1.qualifying_session_key(config.season, config.round_number)
    if not quali or not openf1.driver_info(quali):
        raise LookupError("OpenF1 has no entry list")
    last_year = config.historical_round and openf1.race_session_key(config.historical_year, config.historical_round)
    if last_year:
        openf1.laps(last_year)


def export_upcoming(season: int, rnd: int, out: Path, events: dict, patient: bool = False) -> bool:
    """Publish the model's call for a race whose qualifying has run. False if there's no qualifying yet.

    It's published once and then stands, so with `patient` it has to wait for everything it should be based on.
    """
    config = config_for(season, rnd)
    try:
        quali = sessions.results(season, rnd, "Q")
    except ValueError:
        return False
    weather = fetch_race_day_weather(config.lat, config.lon, config.race_date)
    forecast = {"rain": round(weather["rain_probability"], 2), "temp": round(weather["temperature"], 1)} if weather["source"] == "open-meteo" else None
    if patient:
        gather(config)
        if not forecast:
            raise LookupError("no forecast for race day")
    print(f"[export] R{rnd:>2} {config.race_name} — qualifying is in, predicting with the live forecast")
    df = run_prediction(config, weather_override=weather)
    if df is None:
        return False
    grid = df.sort_values("QualifyingPosition", kind="stable")["Driver"].tolist()
    race = {**_race_shell(season, config, events.get(rnd, {})), "status": "predicted", "predictedLive": True,
            "model": config.model_type, "metrics": None, "grid": grid, "modelOrder": df["Driver"].tolist(),
            "result": [], "entrants": entrants(df, quali, {**_known_colours(out), **_quali_info(season, rnd)}),
            "forecast": forecast}
    _write(race_file(out, rnd), race)
    _write(out / "predictions" / f"R{rnd:02d}.json", build_prediction_payload(season, config, df))
    return True


# ─── season and index files ────────────────────────────────────────────────────

def rebuild_season(season: int, out: Path, events: dict) -> dict:
    races = {}
    for path in sorted((out / "races").glob("R*.json")):
        race = _read(path)
        races[race["round"]] = race
    calendar = []
    for rnd in season_rounds(season) or sorted(races):
        race = races.get(rnd)
        if race is None:
            config = config_for(season, rnd)
            race = {**_race_shell(season, config, events.get(rnd, {})), "status": "scheduled", "model": config.model_type,
                    "metrics": None}
        calendar.append(race)
    payload = {
        "season": season,
        "aggregate": season_aggregate(calendar),
        "races": [{k: r.get(k) for k in ("round", "name", "short", "locality", "countryCode", "date", "hasSprint",
                                         "status", "model", "metrics", "circuitId")} for r in calendar],
        "drivers": driver_summaries(calendar),
        "sprints": sprint_results(calendar),
        "sources": ["Model results: this project's backtest (pre-race data only)",
                    "Race results: Jolpica", ATTRIBUTION],
    }
    _write(out / "season.json", payload)
    return payload


def rebuild_index(root: Path) -> dict:
    seasons, upcoming = [], []
    for path in sorted(root.glob("*/season.json"), reverse=True):
        s = _read(path)
        done = sum(r["status"] == "completed" for r in s["races"])
        seasons.append({"season": s["season"], "rounds": len(s["races"]), "completed": done,
                        "aggregate": s["aggregate"]})
        upcoming += [{"season": s["season"], "round": r["round"], "name": r["name"], "date": r["date"]}
                     for r in s["races"] if r["status"] == "predicted" and (r["date"] or "") >= now().date().isoformat()]
    with_results = [s["season"] for s in seasons if s["completed"]]
    index = {"seasons": seasons, "default": max(with_results) if with_results else None,
             "next": min(upcoming, key=lambda r: (r["season"], r["round"])) if upcoming else None}
    _write(root / "seasons.json", index)
    return index


def save_backtest(season: int, rows: list[dict]) -> None:
    """Merge newly scored rounds into backtest_results/{season}_vs_grid.json."""
    path = PROJECT_ROOT / "backtest_results" / f"{season}_vs_grid.json"
    merged = {r["round"]: r for r in (_read(path) or {}).get("races", [])}
    merged.update({int(r["round"]): r for r in rows})
    df = pd.DataFrame([merged[k] for k in sorted(merged)])
    path.write_text(json.dumps({
        "year": season, "races": df.to_dict(orient="records"), "aggregate": aggregate(df),
        "notes": ["baseline_* scores the qualifying order ('finish where you started')",
                  "Backtests use a neutral dry-day forecast: rain 0%, 22°C, humidity 50%, wind 2 m/s",
                  "Races predicted live keep the call published before the race"],
    }, indent=1, default=_json_default))
    agg = aggregate(df)
    print("\n" + df[SCALAR_COLUMNS].to_string(index=False, float_format=lambda x: f"{x:.3f}"))
    print(f"\nModel  : rho {agg['mean_spearman_rho']:+.3f}  top3 {agg['mean_top3_hit_rate']:.2f}/3  mae {agg['mean_mae_position']:.2f}")
    print(f"Grid   : rho {agg['baseline_mean_spearman_rho']:+.3f}  top3 {agg['baseline_mean_top3_hit_rate']:.2f}/3  mae {agg['baseline_mean_mae_position']:.2f}")
    print(f"Model beats grid on rho in {agg['races_model_beats_grid']} of {agg['n_races']} races")


# ─── qualifying, sprints, standings, calendar, circuits ────────────────────────

def qualifying_of(race: dict) -> dict | None:
    """A race's qualifying stats: the official times at least, with sectors and speeds once OpenF1 gives them out."""
    full = lambda stats: any(q["laps"] is not None for q in (stats or {}).values())  # noqa: E731
    season, rnd = race["season"], race["round"]
    try:
        stats = season_extras.qualifying_stats(season, rnd, openf1.session_on(season, race["date"], "Qualifying"))
    except Exception as exc:
        print(f"  ⚠️ R{rnd}: no sectors or speeds from OpenF1 ({str(exc)[:80]})")
        stats = season_extras.qualifying_stats(season, rnd, None)
    return stats if full(stats) or not full(race.get("quali")) else race["quali"]


def add_weekend(season: int, out: Path, rnd: int) -> None:
    """Qualifying stats, and the sprint result if there was one, in a race's file."""
    race = _read(race_file(out, rnd))
    parts = {"quali": qualifying_of(race), "sprint": season_extras.sprints(season).get(rnd) if race["hasSprint"] else None}
    added = {name: part for name, part in parts.items() if part and part != race.get(name)}
    if added:
        _write(race_file(out, rnd), {**race, **added})
        print(f"[extras] {season} R{rnd:>2} {race['name']}: {' + '.join(added)}")


def write_standings(season: int, out: Path) -> None:
    table = season_extras.standings(season)
    if table:
        _write(out / "standings.json", table)


def add_extras(season: int, root: Path, rounds: list[int] | None = None) -> None:
    """Qualifying stats and sprint results in the race files, plus standings.json, calendar.json and circuits.json.

    Only race files without them are filled, unless `rounds` names some. Run
    rebuild_season afterwards: season.json sums these up.
    """
    out = root / str(season)
    for path in sorted((out / "races").glob("R*.json")):
        race = _read(path)
        lacks = not race.get("quali") or (race["hasSprint"] and not race.get("sprint"))
        if race["round"] in rounds if rounds else lacks:
            add_weekend(season, out, race["round"])
    write_standings(season, out)
    write_calendar(root)
    write_circuits(root)


def write_calendar(root: Path) -> None:
    """calendar.json for the season that still has a session to come: this year's, or else next year's.

    `checked` is when it was last seen to be right, renewed every four weeks. That makes a change to commit in the
    winter too: GitHub stops a project's scheduled jobs after 60 days without one.
    """
    path, today = root / "calendar.json", now().date()
    for year in (today.year, today.year + 1):
        calendar = season_extras.calendar(year)
        if calendar and datetime.fromisoformat(calendar["events"][-1]["sessions"][-1]["end"]) > now():
            saved = _read(path) or {}
            checked = saved.pop("checked", "")
            if saved != calendar or checked < (today - timedelta(days=28)).isoformat():
                _write(path, {**calendar, "checked": today.isoformat()})
                print(f"[extras] calendar: {year}, {len(calendar['events'])} race weekends")
            return


def write_circuits(root: Path) -> None:
    """circuits.json: every circuit raced on in the exported seasons or on the coming calendar. Only new ones are downloaded.

    One that joins a file already there says `since` when the daily challenge may ask about it: from the day after tomorrow,
    when today's puzzle is over all round the world. So the puzzles up to then stay what they were.
    """
    known = _read(root / "circuits.json") or {}
    joining = {"since": (now().date() + timedelta(days=2)).isoformat()} if known else {}
    wanted = {_read(path)["circuitId"] for path in root.glob("*/races/R*.json")}
    wanted |= {e["circuitId"] for e in (_read(root / "calendar.json") or {}).get("events", [])}
    for circuit_id in sorted(filter(None, wanted - set(known))):
        if circuit_id in PLACES and circuit_id in CIRCUITS:
            known[circuit_id] = {**circuit_card(circuit_id, CIRCUITS[circuit_id].outline), **joining}
            print(f"[extras] circuit: {known[circuit_id]['name']}")
    _write(root / "circuits.json", {k: known[k] for k in sorted(known)})


# ─── entry points ──────────────────────────────────────────────────────────────

def race_starts(season: int) -> dict[int, datetime]:
    """Lights-out time (UTC) of every Grand Prix on the calendar."""
    out = {}
    for _, r in sessions.race_calendar(season).iterrows():
        t = r.get("raceTime")
        t = t if isinstance(t, dtime) else dtime(12, 0)
        out[int(r["round"])] = datetime.combine(pd.Timestamp(r["raceDate"]).date(), t.replace(tzinfo=t.tzinfo or timezone.utc))
    return out


def events_by_round(season: int, listed: list[dict]) -> dict[int, dict]:
    """FastF1's names and places under Jolpica's numbers.

    They're matched by date: once a race is cancelled or moved, the two can number the rest differently for a while.
    """
    day = lambda event: datetime.fromisoformat(event["date"]).date()  # noqa: E731  (local, so Las Vegas is a day earlier)
    return {rnd: {**event, "round": rnd} for rnd, start in race_starts(season).items() for event in listed
            if event["date"] and abs((day(event) - start.date()).days) <= 1}


def has_result(season: int, rnd: int) -> bool:
    """True once the race classification is published."""
    try:
        return len(fetch_actual_result(season, rnd)) >= 3
    except ValueError:
        return False


def export(season: int, rounds: list[int] | None, with_laps: bool, root: Path) -> None:
    _enable_fastf1_cache()
    out = root / str(season)
    events = events_by_round(season, get_events(season))
    _write(out / "events.json", list(events.values()))
    starts = race_starts(season)
    candidates = rounds or [r for r in season_rounds(season) if r in starts and starts[r] <= now() + timedelta(days=3)]
    completed, upcoming = [], []
    for r in candidates:
        if r in starts and starts[r] > now():
            upcoming.append(r)  # predictions are only ever published before lights out
        elif has_result(season, r):
            completed.append(r)
        else:
            print(f"⚠️ R{r}: the race has run but its result isn't available yet; skipped")
    rows = export_completed(season, completed, with_laps, out, events)
    for r in upcoming:
        export_upcoming(season, r, out, events)
    add_extras(season, root, completed + upcoming)
    rebuild_season(season, out, events)
    index = rebuild_index(root)
    if rows:
        save_backtest(season, rows)
    print(f"✅ Wrote {out} (default season on the site: {index['default']}, next predicted race: {index['next']})")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", type=int, default=now().year)
    parser.add_argument("--rounds", type=lambda s: [int(x) for x in s.split(",") if x.strip()], default=None)
    parser.add_argument("--no-laps", action="store_true", help="Skip lap-by-lap positions (faster, smaller cache)")
    parser.add_argument("--extras", action="store_true", help="Everything except the model: qualifying stats, sprints, standings, calendar, circuits")
    parser.add_argument("--out", type=Path, default=DATA_ROOT)
    args = parser.parse_args()
    if args.extras:
        _enable_fastf1_cache()
        add_extras(args.season, args.out, args.rounds)
        season_dir = args.out / str(args.season)
        rebuild_season(args.season, season_dir, {e["round"]: e for e in _read(season_dir / "events.json") or []})
    else:
        export(args.season, args.rounds, not args.no_laps, args.out)
