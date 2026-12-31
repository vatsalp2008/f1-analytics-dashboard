# F1 Analytics: can a model call Ferrari's Sunday?

[![CI](https://github.com/vatsalp2008/f1-analytics-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/vatsalp2008/f1-analytics-dashboard/actions/workflows/ci.yml)
· Live site: **https://vatsalp2008.github.io/f1-analytics-dashboard/**

A machine-learning race predictor, replayed against every Grand Prix of the 2025 Formula 1 season,
wrapped in a Ferrari-themed fan site where you call the podium before the model does.

> Unofficial fan project. Not affiliated with, endorsed by or connected to Formula 1, the FIA or Scuderia Ferrari.

## What's here

- **The site** (React + Vite, static): a landing page (Hamilton at Suzuka, Ferrari's season race by race, a
  real "heart vs model" replay of Monaco, every race scored, #16 / #44 driver cards) and a five-step **race page**
  for each round: starting grid → your podium pick → the model's call → what happened → the score
  (you vs the model vs simply copying the grid), with a lap-by-lap position chart.
- **The model** (`utils/predictor.py`): per race, a gradient-boosted regressor (scikit-learn GBM or XGBoost)
  over 16 inputs — qualifying time and position, season average, recent form, momentum, sprint result,
  consistency, reliability, championship points, a track-specialist rating, start-position advantage and
  four weather values — then per-circuit rules temper it (at Monaco the grid counts for more).
- **The backtest** (`utils/backtest.py`): each 2025 race is predicted using only what was known before the
  start, then scored against the real result **and** against the obvious baseline: "everyone finishes where
  they started".
- **The telemetry replay** (`/replay`, FastAPI backend): the original race-replay viewer, built on
  [Tom Shaw's F1 Race Replay](https://github.com/IAmTomShaw/f1-race-replay).

## Results (2025, all completed races)

| Score (mean over 24 races) | Model | Starting grid |
| --- | --- | --- |
| Rank correlation with the real order | 0.59 | **0.65** |
| Podium finishers called (out of 3) | 1.83 | **2.25** |
| Average position error (places) | 3.84 | **3.34** |
| Races where the model's order beat the grid | 8 of 24 | |

The honest headline: **the starting grid is a hard baseline to beat.** Over the season the model's order
correlates with the real result less well than the qualifying order does, and it calls fewer podium
finishers. It does beat the grid in 8 races, most clearly at Silverstone, Imola and Qatar, and falls furthest
behind at Montréal, Baku and Austin. Rank correlation is Spearman's ρ over the whole field (1 = perfect, 0 = chance).

## How the data flows

```
FastF1 (results, via Jolpica)  ─┐
OpenF1 (lap times, team colours) ┼─> utils/predictor.py ─> utils/backtest.py ─> scripts/export_site_data.py
Open-Meteo (live forecasts)    ─┘                                               └─> frontend/public/data/2025/*.json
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
f1env/bin/python scripts/export_site_data.py   # backtest + site data -> frontend/public/data/2025

npm run dev                               # FastAPI on :8000 + site on http://localhost:5173
```

The landing and race pages only need the exported JSON, so `npm run dev --prefix frontend` alone is enough
to browse them. The telemetry replay needs the backend, and races that aren't already cached may fail to load
without an F1 TV login (see above).

Other entry points: `f1env/bin/python races/08_monaco.py` (one race, live forecast) and
`f1env/bin/python scripts/run_backtest.py` (backtest table in the terminal).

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

## Project structure

```
races/              24 race configs (01_australia.py … 24_abu_dhabi.py), per-circuit tuning
utils/              predictor, backtest, sessions (FastF1), openf1, circuit outlines, weather, season metrics
scripts/            export_site_data.py, fetch_photos.py, run_backtest.py
backend/            FastAPI: telemetry replay + predictions API
frontend/src/       pages/ (Landing, RaceFlow, ReplayPage), components/rosso/, styles/rosso.css
frontend/public/    data/2025/*.json (exported), img/ (photos + credits.json)
backtest_results/   saved backtest runs
tests/              pytest suite
frontend/e2e/       Playwright smoke tests
.github/workflows/  CI and GitHub Pages deploy
desktop/            legacy Arcade replay GUI
```

## Credits

- Race results: [FastF1](https://github.com/theOehrly/Fast-F1) via the [Jolpica F1 API](https://api.jolpi.ca/ergast/)
- Lap data and team colours: [OpenF1](https://openf1.org)
- Circuit outlines: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT)
- Photos: Wikimedia Commons, CC BY / CC BY-SA — authors and licences in `frontend/public/img/credits.json`
  and in the site footer
- Weather forecasts: [Open-Meteo](https://open-meteo.com)
- Replay viewer: [F1 Race Replay](https://github.com/IAmTomShaw/f1-race-replay) by Tom Shaw
- Layout inspiration: Dimitri Alexis's "Formula 1 Website Redesign" on Dribbble

MIT licence.
