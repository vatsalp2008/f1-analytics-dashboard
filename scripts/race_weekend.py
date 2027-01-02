"""Keep the site up to date through a race weekend with nobody watching: .github/workflows/race-weekend.yml runs this.

    python scripts/race_weekend.py             the model's call, the result, qualifying and sprint, tables, calendar
    python scripts/race_weekend.py --replays   replays that aren't there yet, or that show a result changed since
    python scripts/race_weekend.py --missing   what should be there by now and isn't; fails if there is anything

Every run does what has become possible since the last one. Results come out hours after a race, OpenF1 is closed
while cars are on track, and any of the sources can be down for a while, so what fails is left for the next run.
For two weeks a result is compared with the official one: penalties and disqualifications can come days later.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from backend.f1_service import get_events  # noqa: E402
from scripts import export_replay, export_site_data as site  # noqa: E402
from utils import openf1, sessions  # noqa: E402
from utils.circuits import config_for  # noqa: E402
from utils.predictor import _enable_fastf1_cache  # noqa: E402

AHEAD = timedelta(days=3)  # how long before a race its qualifying can be
LAST_CHANCE = timedelta(hours=6)  # the job runs every four hours, give or take, so later than this there may be no other run before the race
WEEKEND = timedelta(days=3)
REPORTED = timedelta(days=7)  # what's missing is reported once, on the Monday after the race


def attempt(what: str, step, *args):
    """What a step returns, or None if it didn't work out this time."""
    try:
        return step(*args)
    except Exception as exc:
        print(f"⏳ {what}: left for the next run ({type(exc).__name__}: {str(exc)[:160]})", flush=True)
        return None


def saved(out: Path) -> list[dict]:
    """A season's race files."""
    return [site._read(path) for path in sorted((out / "races").glob("R*.json"))]


def renumbered(season: int, root: Path) -> list[str]:
    """Published races whose number belongs to another one now: one before them was taken off the calendar afterwards."""
    circuits = {int(row["round"]): row["circuitId"] for _, row in sessions.race_calendar(season).iterrows()}
    return [f"R{race['round']} was published as the {race['name']}, and is another race now" for race in saved(root / str(season))
            if circuits and circuits.get(race["round"]) != race["circuitId"]]


def finished(out: Path, within: timedelta) -> list[dict]:
    """The races of the last days that have a result."""
    since = (site.now() - within).date().isoformat()
    return [race for race in saved(out) if race["status"] == "completed" and race["date"] > since]


# ─── everything but the replays ────────────────────────────────────────────────

def same_result(a: list[dict], b: list[dict]) -> bool:
    """Whether two classifications agree on what counts. Names and colours depend on which sources could be had."""
    return [[row[k] for k in ("code", "grid", "order", "finish", "points")] for row in a] == [
        [row[k] for k in ("code", "grid", "order", "finish", "points")] for row in b]


def update_result(season: int, rnd: int, out: Path, events: dict) -> None:
    """A race's result and how the model's call did: when it comes out, and again if it has changed or had no laps yet."""
    if not site.has_result(season, rnd):
        print(f"R{rnd}: no result yet")
        return
    race = site._read(site.race_file(out, rnd))
    if race and race["status"] == "completed" and (race.get("laps") or {}).get("total"):
        if same_result(race["result"], site.classification(sessions.results(season, rnd, "R"))):
            return
        print(f"R{rnd}: the official result has changed")
    if race:
        rows = [site.rescore(season, race, True, out, events)]
    else:  # no call was published, so the model is run now, on what was known before the race
        if site.now() - site.race_starts(season)[rnd] < timedelta(days=1):
            site.gather(config_for(season, rnd))  # after a day it does with what there is
        rows = site.export_completed(season, [rnd], True, out, events)
    if rows:
        site.save_backtest(season, rows)


def update(season: int, root: Path) -> None:
    """Whatever has come in since the last run, for the race under way and those of the last two weeks."""
    out, now = root / str(season), site.now()
    starts = attempt("the calendar of races", site.race_starts, season) or {}
    have = {race["round"]: race["status"] for race in saved(out)}
    raced = [r for r, start in starts.items() if start <= now and (now - start < openf1.SETTLES or have.get(r) != "completed")]
    coming = [r for r, start in starts.items() if now < start <= now + AHEAD]
    if raced or coming:
        listed = attempt("names and places", get_events, season) or site._read(out / "events.json") or []
        events = site.events_by_round(season, listed)
        for rnd in coming:
            if rnd not in have:  # once it's out, the call stands
                attempt(f"R{rnd}, the model's call", site.export_upcoming, season, rnd, out, events, starts[rnd] - now > LAST_CHANCE)
        for rnd in raced:
            attempt(f"R{rnd}, the result", update_result, season, rnd, out, events)
        for rnd in raced + coming:
            if site.race_file(out, rnd).exists():
                attempt(f"R{rnd}, qualifying and sprint", site.add_weekend, season, out, rnd)
        if saved(out):
            site._write(out / "events.json", list(events.values()))
            attempt("the championship tables", site.write_standings, season, out)
            attempt("the season's summary", site.rebuild_season, season, out, events)
            attempt("the list of seasons", site.rebuild_index, root)
    attempt("the coming calendar", site.write_calendar, root)
    attempt("new circuits", site.write_circuits, root)


# ─── replays ───────────────────────────────────────────────────────────────────

def replay_is_due(root: Path, race: dict) -> bool:
    """Whether a race has no replay yet, or one that shows another result."""
    replay = site._read(root / "replay" / str(race["season"]) / f"R{race['round']:02d}.json")
    shown = [(c["code"], c["finish"], bool(c.get("pitStart"))) for c in replay["cars"]] if replay else []
    there = {code for code, *_ in shown}  # OpenF1 doesn't know those who never left the garage
    return not shown or shown != [(r["code"], r["finish"], r["grid"] is None) for r in race["result"] if r["code"] in there]


def passes_tests(season: int, rnd: int) -> bool:
    """Whether the published data's own tests have nothing against a race's replay."""
    return not subprocess.run([sys.executable, "-m", "pytest", "-q", "tests/test_site_data.py", "-k", f"replay and [{season}-{rnd}]"], cwd=PROJECT_ROOT).returncode


def tested_replay(season: int, rnd: int, root: Path) -> str:
    """Make a race's replay. If that goes wrong or it doesn't pass its tests, everything is as it was before."""
    replay = root / "replay" / str(season) / f"R{rnd:02d}.json"
    files = [replay, replay.with_suffix(".bin.gz"), site.race_file(root / str(season), rnd)]
    before = [path.read_bytes() if path.exists() else None for path in files]
    try:
        line = export_replay.export_race(season, rnd, root, True, False)
        if not passes_tests(season, rnd):
            raise RuntimeError("it doesn't pass its tests")
        return line
    except Exception:
        for path, content in zip(files, before):
            path.unlink(missing_ok=True) if content is None else path.write_bytes(content)
        raise


def update_replays(season: int, root: Path, again: bool) -> None:
    """The replays that are due. `again` repeats this weekend's too: OpenF1 fills in some of it hours after the race."""
    out = root / str(season)
    fresh = {race["round"] for race in finished(out, WEEKEND)} if again else set()
    due = [race for race in finished(out, openf1.SETTLES) if race["round"] in fresh or replay_is_due(root, race)]
    if due and not openf1.is_open():
        print("⏳ replays: left for the next run (OpenF1 is closed while cars are on track)")
        return
    for race in due:
        line = attempt(f"R{race['round']}, the replay", tested_replay, season, race["round"], root)
        if line:
            print(f"R{race['round']} {race['name']}: {line}", flush=True)
    if due:
        attempt("the list of replays", export_replay.write_index, root)
        attempt("the season's summary", site.rebuild_season, season, out, {e["round"]: e for e in site._read(out / "events.json") or []})


# ─── the check after the weekend ───────────────────────────────────────────────

def missing(season: int, root: Path) -> list[str]:
    """What the races of the last week should have by now and don't."""
    out, now = root / str(season), site.now()
    over = lambda start: timedelta(hours=12) < now - start < REPORTED  # noqa: E731
    starts = site.race_starts(season)
    if not starts:
        races = [s["start"] for e in (site._read(root / "calendar.json") or {}).get("events", []) for s in e["sessions"] if s["name"] == "Race"]
        return [f"everything: Jolpica has no calendar for {season}"] if any(over(datetime.fromisoformat(t)) for t in races) else []
    gaps, done = [], []
    for rnd, start in starts.items():
        if not over(start):
            continue
        race = site._read(site.race_file(out, rnd))
        if not race or race["status"] != "completed":
            gaps.append(f"R{rnd}: the result")
            continue
        done.append(rnd)
        if all(q["laps"] is None for q in (race.get("quali") or {}).values()):
            gaps.append(f"R{rnd}: the qualifying stats" + (", beyond the official times" if race.get("quali") else ""))
        if race["hasSprint"] and not race.get("sprint"):
            gaps.append(f"R{rnd}: the sprint")
        if replay_is_due(root, race):
            gaps.append(f"R{rnd}: the replay")
    table = site._read(out / "standings.json")
    if done and (not table or table["round"] < max(done)):
        gaps.append(f"the championship tables after R{max(done)}")
    return gaps


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", type=lambda text: int(text or site.now().year), default="", help="this year's if it's left empty")
    parser.add_argument("--replays", action="store_true", help="only the replays")
    parser.add_argument("--again", action="store_true", help="with --replays: this weekend's too, now that OpenF1 has everything")
    parser.add_argument("--missing", action="store_true", help="list what should be there by now and isn't")
    parser.add_argument("--data", type=Path, default=site.DATA_ROOT)
    args = parser.parse_args()
    _enable_fastf1_cache()
    if moved := attempt("the numbers of the races", renumbered, args.season, args.data):
        print(*moved, "Nothing is updated until their files have the new numbers.", sep="\n")
        sys.exit(1 if args.missing else 0)
    elif args.missing:
        gaps = missing(args.season, args.data)
        print("\n".join(f"Missing: {gap}" for gap in gaps) or "Nothing is missing.")
        sys.exit(1 if gaps else 0)
    elif args.replays:
        update_replays(args.season, args.data, args.again)
    else:
        update(args.season, args.data)
