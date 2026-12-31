# F1 Analytics: can a model call Ferrari's Sunday?

[![CI](https://github.com/vatsalp2008/f1-analytics-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/vatsalp2008/f1-analytics-dashboard/actions/workflows/ci.yml)
· Live site: **https://vatsalp2008.github.io/f1-analytics-dashboard/**

A machine-learning race predictor, replayed against every Grand Prix of the 2025 and 2026 Formula 1
seasons and published live after qualifying, wrapped in a Ferrari-themed fan site where you call the
podium before the model does.

> Unofficial fan project. Not affiliated with, endorsed by or connected to Formula 1, the FIA or Scuderia Ferrari.

## What's here

- **The site** (React + Vite, static): a landing page per season (Hamilton at Suzuka, Ferrari's season race by
  race, a real "heart vs model" replay of Ferrari's best race, every race scored, a season-by-season comparison,
  #16 / #44 driver cards plus any driver you choose to follow) and a five-step **race page** for each round:
  starting grid → your podium pick → the model's call → what happened → the score (you vs the model vs simply
  copying the grid), with a lap-by-lap position chart. Races whose prediction is published but which haven't
  run yet stop after the model's call until the result is in.
- **The model** (`utils/predictor.py`): per race, a gradient-boosted regressor (scikit-learn GBM or XGBoost)
  over 16 inputs — qualifying time and position, season average, recent form, momentum, sprint result,
  consistency, reliability, championship points, a track-specialist rating, start-position advantage and
  four weather values — then per-circuit rules temper it (at Monaco the grid counts for more).
- **The backtest** (`utils/backtest.py`): each race is predicted using only what was known before the
  start, then scored against the real result **and** against the obvious baseline: "everyone finishes where
  they started".
- **Live predictions** ([`race-weekend.yml`](.github/workflows/race-weekend.yml)): during the season a scheduled
  workflow publishes the model's call after qualifying, with the live forecast, and scores that exact
  published call once the result is out.
- **The telemetry replay** (`/replay`, FastAPI backend): the original race-replay viewer, built on
  [Tom Shaw's F1 Race Replay](https://github.com/IAmTomShaw/f1-race-replay).

## Results

Mean over every race of each season. Bold marks the better of model and grid.

| Score | 2025 model | 2025 grid | 2026 model | 2026 grid |
| --- | --- | --- | --- | --- |
| Rank correlation with the real order | 0.60 | **0.66** | 0.61 | **0.70** |
| Podium finishers called (out of 3) | 1.79 | **2.25** | 1.61 | **1.70** |
| Average position error (places) | 3.81 | **3.33** | 4.06 | **3.35** |
| Races where the model's order beat the grid | 9 of 24 | | 6 of 23 | |

The honest headline: **the starting grid is a hard baseline to beat.** In both seasons the model's order
correlates with the real result less well than the qualifying order does, and it calls fewer podium finishers.
In 2025 it beat the grid most clearly at Silverstone, Qatar and Imola and fell furthest behind at Montréal, Baku
and Austin. 2026 brought new rules and a 22-car grid: the model's overall correlation held up (0.61), but the
grid got easier to follow, and the model's worst days were Silverstone and Interlagos. Rank correlation is
Spearman's ρ over the whole field (1 = perfect, 0 = chance).

How the scores are made: retirements and disqualifications come from the official classification (a
classified P19 or P20 in a 22-car race is a finish), drivers who set no qualifying time start from the back
of the predicted grid instead of being left out, and backtests use a neutral dry-day forecast.

## How the data flows

```
FastF1 (results, via Jolpica)  ─┐
OpenF1 (lap times, team colours) ┼─> utils/predictor.py ─> utils/backtest.py ─> scripts/export_site_data.py
Open-Meteo (live forecasts)    ─┘                                               └─> frontend/public/data/{season}/*.json
                                                                                     └─> static React site
```

**Why OpenF1?** Since 15 October 2026, F1's live-timing archive (`livetiming.formula1.com/static`) answers
401 unless the request carries an F1 TV subscription token, so FastF1 can no longer download lap timing or
car telemetry on an empty cache ([Fast-F1#978](https://github.com/theOehrly/Fast-F1/issues/978)). Race
results still load through FastF1's Jolpica (Ergast) backend; previous-year lap times (the model's training
target) and lap-by-lap positions now come from OpenF1's free historical API (`utils/openf1.py`). Numbers
produced before the lockdown (`backtest_results/2025*.json` other than `2025_vs_grid.json`) used F1's own
timing data and can't be reproduced exactly any more.

FastF1 also caps itself at 500 uncached requests per hour; every refused timing request counts, so
`utils/sessions.py` loads each schedule and session once per process.

## Run it

```bash
python3 -m venv f1env
npm run install-all                       # Python deps + both npm installs
f1env/bin/python -m pip install -r requirements-dev.txt

f1env/bin/python scripts/fetch_photos.py       # licensed photos -> frontend/public/img (+ credits.json)
f1env/bin/python -I scripts/fetch_driver_photos.py  # a face for every driver -> frontend/public/img/drivers
f1env/bin/python scripts/export_site_data.py --season 2025   # backtest + site data -> frontend/public/data/2025
f1env/bin/python scripts/export_site_data.py --season 2026

npm run dev                               # FastAPI on :8000 + site on http://localhost:5173
```

The landing and race pages only need the exported JSON, so `npm run dev --prefix frontend` alone is enough
to browse them. The telemetry replay needs the backend, and races that aren't already cached may fail to load
without an F1 TV login (see above).

Other entry points: `f1env/bin/python scripts/predict_race.py --season 2026 --round 6` (one race, live
forecast), `f1env/bin/python scripts/run_backtest.py 2026` (backtest table in the terminal) and
`f1env/bin/python scripts/export_site_data.py --live` (what the race-weekend workflow runs).

The legacy desktop replay GUI needs two more packages: `pip install -r requirements-desktop.txt`.

### Tests and checks

```bash
f1env/bin/python -m pytest -q             # scoring, season metrics, exporter, OpenF1 lap maths, circuit outlines
npm test --prefix frontend                # podium scoring, formatting, data loading
npm run lint --prefix frontend
npm run test:e2e --prefix frontend        # Playwright: builds the Pages version, clicks through it
                                          # (desktop, phone, reduced motion); locally uses your Google Chrome
```

### Continuous integration and deployment

Every pull request and every push to `main` runs [`ci.yml`](.github/workflows/ci.yml): pytest on Python 3.14,
then lint, unit tests and the Playwright smoke tests against the production build. When `main` passes,
[`deploy.yml`](.github/workflows/deploy.yml) publishes `frontend/dist` to GitHub Pages
(one-time setup: repo **Settings → Pages → Source: GitHub Actions**). The hosted build has no Python
backend, so its replay page explains how to run the replay locally instead.

From March to December, [`race-weekend.yml`](.github/workflows/race-weekend.yml) runs every four hours from
Friday to Monday. It only touches rounds whose state changed: once qualifying is published it commits the
model's call, and once the race classification is out it scores that call, then redeploys. A prediction is
never published after lights out. FastF1 caches API responses for 12 hours, so a call can appear up to about
half a day after qualifying ends, still well before the race. Trigger it by hand from the Actions tab
(`workflow_dispatch`) to test it.

## Project structure

```
utils/              predictor, backtest, circuits (per-circuit tuning, configs for any season), sessions
                    (FastF1/Jolpica), openf1, circuit outlines, weather, season metrics
scripts/            export_site_data.py, predict_race.py, fetch_photos.py, run_backtest.py
backend/            FastAPI: telemetry replay + predictions API
frontend/src/       pages/ (Landing, RaceFlow, ReplayPage), components/rosso/, styles/rosso.css
frontend/public/    data/seasons.json + data/{2025,2026}/*.json (exported), img/ (photos + credits.json)
backtest_results/   saved backtest runs
tests/              pytest suite
frontend/e2e/       Playwright smoke tests
.github/workflows/  CI, GitHub Pages deploy, race-weekend predictions
desktop/            legacy Arcade replay GUI
```

## Credits

- Race results: [FastF1](https://github.com/theOehrly/Fast-F1) via the [Jolpica F1 API](https://api.jolpi.ca/ergast/)
- Lap data and team colours: [OpenF1](https://openf1.org)
- Circuit outlines: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT)
- Photos: Wikimedia Commons, CC BY / CC BY-SA — authors and licences in `frontend/public/img/credits.json`
  and in the site footer
- Driver portraits: Wikimedia Commons (each driver's Wikipedia lead photo unless overridden), CC BY / CC BY-SA /
  CC0, cropped around the face with Apple's Vision framework — credits in `frontend/public/img/drivers/credits.json`
  and in the footer
- Weather forecasts: [Open-Meteo](https://open-meteo.com)
- Replay viewer: [F1 Race Replay](https://github.com/IAmTomShaw/f1-race-replay) by Tom Shaw
- Layout inspiration: Dimitri Alexis's "Formula 1 Website Redesign" on Dribbble

MIT licence.
