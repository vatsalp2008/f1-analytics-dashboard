# Project status and plan

Current results, how to run everything, and the data story live in the [README](README.md). This page
tracks what has been built and what could come next.

## Done

- **Data after the F1 TV lockdown.** Race results through FastF1/Jolpica; previous-year lap times, lap-by-lap
  positions, team colours and qualifying entry lists from OpenF1. Schedule and session loads are memoised to
  stay under FastF1's 500 requests/hour cap.
- **Honest scoring.** Every race is backtested on pre-race information only and compared with the "finish where
  you started" baseline. The made-up confidence score is gone.
- **Any season.** Race configs come from the official calendar plus per-circuit tuning in
  [utils/circuits.py](utils/circuits.py), keyed by Jolpica circuitId (replaces the 24 `races/*.py` files).
  Retirements and DSQs come from the official classification, so a 22-car grid (2026) is handled.
  Drivers with no qualifying time are placed at the back instead of dropped.
- **The site.** Ferrari fan edition: landing page, season switcher (2025, 2026), five-step race page,
  favourite-driver highlighting, all-races table, season-by-season comparison with the grid.
- **Live predictions.** `.github/workflows/race-weekend.yml` publishes the model's call after qualifying (with
  the live forecast) and scores that published call after the race, then redeploys.
- **Tests and CI.** pytest, Vitest and Playwright smoke tests (desktop, phone, reduced motion) on every pull
  request; GitHub Pages deploy from `main`.

## Next ideas, ranked by value

1. **Beat the grid.** The model trails the qualifying order on average. Ideas: predict position change from the
   grid instead of a lap time; use sprint and long-run practice pace (OpenF1 has practice laps); per-season
   retuning after a rule reset.
2. **Accuracy story page.** A scroll-told `/accuracy` page (easy races, chaos races, model vs grid by season).
3. **Replay on OpenF1.** The telemetry replay still needs F1's timing archive (F1 TV login). OpenF1's
   `location` and `car_data` endpoints could drive it instead, which would also let it run on the hosted site.
4. **Track specialists from data.** `utils/track_specialists.py` regressed the backtest; a softer, recency-weighted
   version might not.
