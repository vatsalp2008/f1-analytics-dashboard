# Project status and plan

Current results, how to run everything, and the data story live in the [README](README.md). This page
tracks what has been built and what could come next.

## Done

- **Data after the F1 TV lockdown.** Results, qualifying and points from Jolpica, a season at a time to stay within its
  limits; previous-year lap times, lap-by-lap positions, team colours and entry lists from OpenF1.
- **Honest scoring.** Every race is backtested on pre-race information only and compared with the "finish where
  you started" baseline. The made-up confidence score is gone.
- **Any season.** Race configs come from the official calendar plus per-circuit tuning in
  [utils/circuits.py](utils/circuits.py), keyed by Jolpica circuitId (replaces the 24 `races/*.py` files).
  Retirements and DSQs come from the official classification, so a 22-car grid (2026) is handled.
  Drivers with no qualifying time are placed at the back instead of dropped.
- **Replay data.** Where every car was, twice a second, in all 47 races of 2025 and 2026, from OpenF1, with the feed's
  faults repaired. No F1 TV login needed.
- **Your team's garage.** The site's new front: choose a team and a driver, then a dashboard in the team's colours with
  a 3D race replay, a podium to call, a title calculator, a daily challenge, news, the next session, form and best
  moments. The Ferrari home page it replaces is in the git history.
- **A page for each race replay.** A wall of races with your team's results, then any of the 47 in 3D: pit stops and
  tyres, a timeline to jump around by, keyboard controls and links to a moment. It replaces the telemetry replay page,
  which needed the Python server and F1's timing archive (F1 TV login).
- **Call a podium against the model.** For every race: qualifying on a board, three drivers to put on the podium, then
  the model's call, the race lap by lap and the score. "You against the model" adds them up and says how good the model
  is, race by race. It replaces the last page with the old design.
- **Play.** What if…? changes any race of a season and counts both championships again, with a link to share each
  version. The daily challenge is one puzzle a day for everyone: a circuit, a driver, a race or a podium to name.
- **A season that looks after itself.** `.github/workflows/race-weekend.yml` publishes the model's call after qualifying,
  with the real forecast, and scores that exact call after the race. The result, the points and the replay follow, and
  are checked against the official result for two weeks. It says so when something is missing.
- **Tests and CI.** pytest, Vitest and Playwright (desktop, phone, reduced motion) on every pull request, each with a
  preview of its own on Cloudflare. `main` goes online once they pass.

## The redesign, in progress

Each step is a pull request into `next`. The live site doesn't change until `next` is merged into `main`.

1. **Launch.** Everything for Cloudflare is ready, and so is the signpost for the old address. What's left is merging
   `next` into `main`, and then running the *Old address* workflow.
2. **A driving game** on the same 3D tracks.

## Next ideas, ranked by value

1. **Beat the grid.** The model trails the qualifying order on average. Ideas: predict position change from the
   grid instead of a lap time; use sprint and long-run practice pace (OpenF1 has practice laps); per-season
   retuning after a rule reset.
2. **Accuracy story page.** A scroll-told `/accuracy` page (easy races, chaos races, model vs grid by season).
3. **Track specialists from data.** `utils/track_specialists.py` regressed the backtest; a softer, recency-weighted
   version might not.
