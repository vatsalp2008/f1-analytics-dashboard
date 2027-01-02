# F1 Analytics: your team's garage

[![CI](https://github.com/vatsalp2008/f1-analytics-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/vatsalp2008/f1-analytics-dashboard/actions/workflows/ci.yml)
· Live site: **https://f1-analytics.vatsalp2008.workers.dev**

[![Pick your team: 2026 Formula 1 cars, each on its team’s colour](frontend/public/img/share.jpg)](https://f1-analytics.vatsalp2008.workers.dev)

Pick your Formula 1 team and your driver, and the site turns into their garage: every race of 2025 and 2026 in 3D,
podiums to call against a machine-learning model, a season to rewrite race by race, a puzzle a day, the news and the
countdown to the next session. Behind it are a race predictor, tested on every Grand Prix of both seasons and published
live after qualifying, and the car positions of all 47 races, packed small enough to be plain files.

> Unofficial fan project. Not affiliated with, endorsed by or connected to Formula 1, the FIA or any team.

## What's here

- **Your garage** (React + Vite, static files): choose one of the eleven teams, then a driver, and the
  site takes the team's colours and its own 2026 car. The choice stays on your device.
- **The dashboard**, laid out like a pit wall:
  - *the big screen*: any of the 47 races on a 3D track, from above or right behind your driver, with the running
    order, gaps, flags and safety cars. Browsers without 3D, and slow devices, get a flat map
  - *call the podium*: a different race each day that you haven't called yet, or the next one once it has qualified,
    and how you're doing against the model
  - *title calculator*: the top of the table as it finished, if only wins counted, or over the second half of the season
  - *daily challenge*: today's puzzle, how many tries you have left, and your streak
  - the next session in your own time with a forecast in race week, the news, your driver's season against their
    team-mate, and their best moments, each of which plays on the big screen
- **A page for watching each race**, filling the window:
  - *which race?* A season as a wall of circuits with your team's result at each, which you can narrow down to your
    podiums, close finishes, the most passes, rain or red flags
  - *the picture*: the whole track, right behind any car, or wherever you drag it, in 3D or as a flat map
    (whichever you choose is remembered)
  - *around it*: the running order with gaps, tyres and pit stops; one driver's place, neighbours and lap times; and
    what happened, as a list to jump around by, for that driver or the whole race
  - a timeline with the safety cars and those moments on it, speeds from 1x to 30x, and keys for everything (`?` lists
    them). A link to any second of a race opens it there, for anyone, without choosing a team first
- **A podium to call for every race**, you against the model, in four steps:
  - *your call*: everyone's qualifying on a board (times, gap to pole, sectors, top speed and their last three
    results), with your team picked out. Press or drag three drivers onto the podium, or let your heart decide
  - *the model*: its podium beside yours, its whole order, and the drivers it disagrees with qualifying about most
  - *the race*: lights out, then every lap in about ten seconds, with the points changing as the order does
  - *the score*: you, the model and simply copying qualifying, with every lap on a chart to look back along. From
    there you can watch the race. One that hasn't been run yet waits at the model's call, with its start time and forecast
- **You against the model**: your score over every race you've called, each race of a season with how close the model
  came and how close copying qualifying did, and a straight answer to "how good is the model?"
- **What if…?**, the title calculator: change any race of a season, and the drivers' and teams' championships are
  counted again, by the official points and tie-breaks:
  - *one press for the big questions*: what if your driver had finished every race? If they had won the title (the page
    gives them just enough wins)? If nobody had been disqualified, or there had been no sprints?
  - *or change a race yourself*: carry a driver to another place, press one who retired to put them back where they
    were running, or leave the race out. While you hold a driver, the page shows the title as it would be if you let go
  - *the season as a chart*: everyone's distance to the leader after each race, with the one that settled it marked
  - your version is in the address, so the link you copy opens it for anyone
- **A daily challenge**: one puzzle a day, the same for everyone, and five tries. In turn it's a circuit from its
  outline, a driver from their results, a race from its lap chart, or a podium from the starting grid. Each miss lights
  a red light and tells you something: how far away the circuit is and in which direction, whether the race came earlier
  or later, which step of the podium is right. Your streak stays on your device and the result you can copy gives nothing
  away. Every earlier puzzle is still there to play, and stays what it was: a season's races only join in once it's over
- **The model** (`utils/predictor.py`): per race, a gradient-boosted regressor (scikit-learn GBM or XGBoost)
  over 16 inputs — qualifying time and position, season average, recent form, momentum, sprint result,
  consistency, reliability, championship points, a track-specialist rating, start-position advantage and
  four weather values — then per-circuit rules temper it (at Monaco the grid counts for more).
- **The backtest** (`utils/backtest.py`): each race is predicted using only what was known before the
  start, then scored against the real result **and** against the obvious baseline: "everyone finishes where
  they started".
- **It keeps itself up to date** ([`race-weekend.yml`](.github/workflows/race-weekend.yml)): during the season the
  model's call is published after qualifying, with the real forecast, and that exact call is scored once the result is
  out. The race's replay, qualifying stats and points follow by themselves. See [During the season](#during-the-season).
- **Replay data for every race** (`scripts/export_replay.py`): where all 20 or 22 cars were, twice a second, for
  all 47 Grands Prix of 2025 and 2026, with lap times, tyres, pit stops, safety cars and on-track passes. About
  0.2 MB per race as static files, so watching one needs no server and no F1 TV login. See
  [Race replays](#race-replays).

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
Jolpica (results, qualifying, points) ─┐
OpenF1 (lap times, team colours)       ┼─> utils/predictor.py ─> utils/backtest.py ─> scripts/export_site_data.py
Open-Meteo (live forecasts)            ─┘                                             └─> frontend/public/data/{season}/*.json

OpenF1 (car positions, laps, tyres, flags) ─> utils/positions.py ─> utils/replay.py ─> scripts/export_replay.py
                                                                                       └─> frontend/public/data/replay/

frontend/public/data ─> static React site <─ /api/news <─ frontend/worker (BBC Sport's feed, and the Guardian's with a key)

scripts/race_weekend.py runs both exporters by itself, from Friday to Monday all season
```

**Why OpenF1?** Since 15 October 2026, F1's live-timing archive (`livetiming.formula1.com/static`) answers
401 unless the request carries an F1 TV subscription token, so FastF1 can no longer download lap timing or
car telemetry on an empty cache ([Fast-F1#978](https://github.com/theOehrly/Fast-F1/issues/978)). Previous-year
lap times (the model's training target) and lap-by-lap positions come from OpenF1's free historical API instead
(`utils/openf1.py`), and FastF1 is only asked for the names and places of the races. Numbers produced before the
lockdown (`backtest_results/2025*.json` other than `2025_vs_grid.json`) used F1's own timing data and can't be
reproduced exactly any more.

**Why not FastF1 for the results?** It has them from [Jolpica](https://api.jolpi.ca/ergast/), which allows four requests
a second and 500 an hour, and asks for every session by itself. Late in a season that's too many, and FastF1 then says
that a session has no result. `utils/jolpica.py` reads a whole season from a few pages and waits its turn.

## Race replays

`scripts/export_replay.py` reads each race's car positions from OpenF1 (about 65 MB of JSON, never saved) and packs
them into about 0.2 MB. That works because the feed snaps every car to one of two lines, one round the track and one
down the pit lane. So a car's position is a single number, how many laps it has driven, stored twice a second, plus
the list of laps it ended in the pits. The shapes of the track and the pit lane are traced from the same race. At 20
of the 21 circuits raced in both seasons, the two tracings of the track agree to about 3 cm.

The feed isn't perfect. The exporter checks it against the official lap and sector times and repairs what it can, in
`utils/positions.py`:

| What goes wrong | Example | What the exporter does |
| --- | --- | --- |
| Positions run seconds late, then snap back | Canada 2025 | drives the cars through that stretch from lap and sector times, at the rhythm of a real lap |
| A car jumps ahead for half a second, then back | every race | finds the smoothest path that a real car could have driven, with limits on acceleration and braking |
| GPS fails, only fixed points around the lap update | Hungary 2026, from minute 9 | uses each point as an exact moment and drives between them |
| Positions stop altogether | Monaco 2026, from minute 6 | drives the cars from lap and sector times alone |
| Cars never appear in the pit lane | China 2026 | borrows the pit lane from the 2025 race and the stops from the timing feed |
| A lap or pit stop is stamped late, or a stop is missing | Britain 2025, Australia 2026 | trusts the measured lap times, and works out stops from when cars were in the pit lane |
| The first 25 laps are missing from the timing feed, or two laps are run together | Miami 2025, Netherlands 2026 | reads each lap off the positions, as the car crosses the line |
| All lap times run behind every other feed | Austria 2026, by 1.8 s | finds true lights out from when the cars leave the grid |
| A car "drives off" just before the feed loses it | Malaysia 2026, Lawson | gives up readings it couldn't have come back from |
| A crashed car is still moving twelve minutes later, on a recovery truck | Monza 2026, Leclerc | counts it as out from where it stopped |
| Tyres listed on the wrong lap, or that nobody drove on | Monaco, Australia 2025 | matches each set to the stop where it went on |

How well that works, over all 47 races: a car typically crosses the line within 0.04 s of its official time, and
within half a second 99 times in 100. The order at the flag matches the official result in 32 races, and in the
other 15 a time penalty changed it afterwards. The tests (`tests/test_replay.py`, `tests/test_positions.py`) break an
invented race in each of these ways and check that the replay still tells the truth.

Each file says how much of it was filled in (`filled`) and where (`gaps`), so the site can say so too. The corrected
lap times also draw the lap chart on the page where you call a race. Races are exported oldest season first, because a race whose own
feed can't show a circuit's grid or pit lane takes them from the other season.

Since every car is on the same line, the feed can't tell which one is on the inside. Any side-by-side gap in the
replay is drawn for clarity, not measured.

```bash
f1env/bin/python scripts/export_replay.py                             # every finished race not exported yet
f1env/bin/python scripts/export_replay.py --season 2026 --rounds 9    # one race, about 45 seconds
f1env/bin/python scripts/export_replay.py --details-only              # rebuild laps, tyres, passes... from saved positions
```

OpenF1's free tier allows 30 requests a minute; `utils/openf1.py` keeps to that.

In the browser, `frontend/src/replay/decode.js` unpacks a race, `model.js` answers questions about any second of it
(where a car is, who leads, by how much), `story.js` picks out what happened and `words.js` says it, `player.js` is the
clock, and `engine/` draws it: `TrackView.js` in 3D or `FlatView.js` as a map. Only `engine/` draws anything, so the
rest is tested against the values Python packed, over all 47 races.

## Run it

The site, with the data that's in this repository:

```bash
npm install --prefix frontend
npm run dev --prefix frontend             # http://localhost:5173
```

Everything it shows is a file, except the news: the dev server answers `/api/news` itself, with the hosted worker's own
code. To make those files again:

```bash
python3 -m venv f1env
f1env/bin/python -m pip install -r requirements.txt -r requirements-dev.txt

f1env/bin/python scripts/export_site_data.py --season 2025   # backtest + site data -> frontend/public/data/2025
f1env/bin/python scripts/export_site_data.py --season 2026
f1env/bin/python scripts/export_site_data.py --season 2026 --extras   # only qualifying stats, sprints, standings, calendar
f1env/bin/python scripts/export_replay.py                    # every finished race that has no replay yet
f1env/bin/python scripts/race_weekend.py                     # what the race-weekend job runs: whatever is new this year

f1env/bin/python -I scripts/fetch_driver_photos.py           # every driver, cut out, in two sizes (macOS 14+)
f1env/bin/python scripts/fetch_team_photos.py                # every 2026 car, cut out (macOS 14+)
npm run share-picture --prefix frontend                      # the picture that shared links show (needs Google Chrome)
```

Other entry points: `f1env/bin/python scripts/predict_race.py --season 2026 --round 6` (one race, live
forecast) and `f1env/bin/python scripts/run_backtest.py 2026` (backtest table in the terminal).

### Tests and checks

```bash
f1env/bin/python -m pytest -q             # scoring, season metrics, exporters, a race weekend with sources that are late
                                          # or down, replay repair, and the published data: every race replays, results
                                          # add up to the official standings
npm test --prefix frontend                # replays against Python's values, best moments, the title calculator against
                                          # both official tables, the daily puzzles, text contrast in all 11 team
                                          # themes, news, scoring
npm run lint --prefix frontend
npm run test:e2e --prefix frontend        # Playwright: builds the site, then picks a team, opens a race at a moment,
                                          # calls a podium, rewrites a season, solves the puzzles... (desktop, phone,
                                          # reduced motion); locally uses your Google Chrome. With SITE_URL=https://...
                                          # in front it tests a site that's already online
```

### Continuous integration and deployment

Every pull request and every push to `main` runs [`ci.yml`](.github/workflows/ci.yml): pytest on Python 3.14, lint and
unit tests, and the browser tests against the production build, with desktop, phone and reduced motion side by side.
When all of it passes on `main`, [`deploy.yml`](.github/workflows/deploy.yml) puts the site on
[Cloudflare Workers](https://developers.cloudflare.com/workers/static-assets/), with the settings in
`frontend/wrangler.jsonc`. Files are served as they are, which is free without a limit. Only the news (`/api/news`) and
addresses that don't exist reach the small worker in `frontend/worker/`. It keeps the news for half an hour, so the BBC
and the Guardian are rarely asked.

A pull request gets a **preview** too: the same site at an address of its own, `pr-12-f1-analytics.NAME.workers.dev` for
number 12. Anyone with the link can open it, and search engines are told to leave it alone.

Publishing needs these secrets (on GitHub: **Settings → Secrets and variables → Actions**). Without the first two,
pull requests are tested but get no preview.

| Secret | What it is |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | The account's ID, from **Account Details** on Cloudflare's *Workers & Pages* page. The account also needs a subdomain there, the `NAME` in the address |
| `CLOUDFLARE_API_TOKEN` | An API token that may *Edit Cloudflare Workers* |
| `GUARDIAN_KEY` | Optional: a free, non-commercial [developer key](https://open-platform.theguardian.com/access/) for stories about the chosen team. Without it the news is the BBC's only |

A domain of your own can be added at any time in Cloudflare's dashboard: the worker's **Settings → Domains & Routes →
Add → Custom Domain**. Then change the address of the picture that shared links show, in `frontend/index.html`.

The site's first address, on GitHub Pages, is a signpost now. [`old-address.yml`](.github/workflows/old-address.yml)
puts it there: it sends every old link to the same page at the new address, and is run by hand from the Actions tab if
that address ever changes.

### During the season

From March to December, [`race-weekend.yml`](.github/workflows/race-weekend.yml) runs
[`scripts/race_weekend.py`](scripts/race_weekend.py) every four hours from Friday to Monday. Each run does what has
become possible since the last one, commits it and puts it online:

- **After qualifying**, the model's call for the race. It's made once and then stands, so it waits for everything it's
  based on (who else is in the race, last year's laps, the forecast) for as long as there will be another run before the
  start, and it's never made after lights out. The qualifying stats come with it, and the sprint if there was one
- **After the race**, the result and how the call did, then the championship tables and the replay. A replay is only
  published if it passes the tests in `tests/test_site_data.py`
- **For two weeks**, the result is compared with the official one. If a penalty or a disqualification has changed it, the
  scores, the points and the replay are made again

Whatever fails is left for the next run: results come out hours after a race, and OpenF1 is closed to free users while
cars are on track, past sessions included. On Monday evening the last run makes the weekend's replay once more, because
OpenF1 fills in some values hours later. Then it lists what is still missing and runs the data and unit tests on
everything new. If something isn't right it fails, and GitHub sends an email. So no news is good news.

A race that's cancelled or moved needs nothing from you, because races are matched by their date. There's one exception:
if a race is taken off the calendar after later ones were published, those get other numbers. The job then changes
nothing more, and says which files need a new number.

In January and February it runs on Mondays to keep the calendar right. That also keeps it alive: GitHub pauses scheduled
workflows in a repository where nothing has happened for 60 days. To run it by hand, use the Actions tab.

### When a new season starts

Most of it goes by itself. These don't, and are best done before the first race:

- **Drivers and teams**: `frontend/src/teams.js` has each team's two drivers and colours, and the year they're from
  (`GRID_SEASON`)
- **Photos**: `scripts/fetch_driver_photos.py` and `scripts/fetch_team_photos.py`. Cutting them out needs a Mac
- **The picture for shared links**: take it again with `npm run share-picture`, once the new cars are in
- **New circuits**: add them to `CIRCUITS` in `utils/circuits.py` and to `PLACES` in `utils/circuit_outlines.py`

## Project structure

```
utils/              predictor, backtest, circuits (per-circuit tuning, configs for any season), jolpica and openf1 (the
                    sources), sessions (calendars and results as tables), circuit outlines, weather, season metrics
                    positions (repairs the car position feed), replay (packs it, and tells the race's story),
                    season extras (qualifying, sprints, standings)
scripts/            export_site_data.py, export_replay.py, race_weekend.py (runs both by itself), predict_race.py,
                    run_backtest.py, fetch_driver_photos.py, fetch_team_photos.py, cutout.swift
frontend/src/       garage/ (choosing a team, a driver or a race, and the backdrop), dashboard/ (a file per panel),
                    watch/ (a race's own page), replay/ (reads and draws races), predict/ (calling a race, and you
                    against the model), play/ (title calculator, daily challenge), pages/ (credits), teams.js (names,
                    colours, drivers), styles/
frontend/worker/    the news, for the one address that isn't a file (on Cloudflare: frontend/wrangler.jsonc)
frontend/share/     draws the picture that shared links show
frontend/public/    data/seasons.json, data/calendar.json, data/circuits.json, data/{2025,2026}/*.json, data/replay/
                    (all exported), img/ (photos + credits.json), fonts/
backtest_results/   saved backtest runs
tests/              pytest suite
frontend/e2e/       Playwright smoke tests
.github/            CI, deployment and previews, the race-weekend job, the signpost at the old address
```

## What's next

1. **A driving game** on the same 3D tracks, with you as the driver.
2. **Beat the grid.** The model trails the qualifying order on average. Ideas: predict the places a driver gains or loses
   instead of a lap time, use the pace from sprints and practice (OpenF1 has those laps), and tune it again after a
   change of rules.
3. **How the model did, as a story**: easy races, chaotic ones, and the model against the grid, told as you scroll.
4. **Track specialists from data.** Working them out from past results made the backtest slightly worse (see
   `utils/season_metrics.py`). A softer version, in which recent races count for more, might not.

## Credits

- Results, qualifying and points: the [Jolpica F1 API](https://api.jolpi.ca/ergast/)
- Names and places of the races: [FastF1](https://github.com/theOehrly/Fast-F1)
- Lap data, car positions, qualifying sectors, calendar and team colours: [OpenF1](https://openf1.org), CC BY-NC-SA 4.0
- Circuit outlines: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT)
- Photos: Wikimedia Commons, CC BY / CC BY-SA. The site's credits page (`/credits`) names every author and licence,
  from the `credits.json` files in `frontend/public/img/drivers` and `teams`
- Driver portraits: Wikimedia Commons (each driver's Wikipedia lead photo unless overridden), CC BY / CC BY-SA /
  CC0, cut out of their backgrounds with Apple's Vision framework
- Team cars: Lukas Raich, 2026 Austrian Grand Prix, Wikimedia Commons, CC BY-SA 4.0, cut out of their backgrounds. The
  picture at the top, which shared links show too, is made of them, so the same licence goes for it
- News: [BBC Sport](https://www.bbc.co.uk/sport/formula1)'s RSS feed, whole and in its own order
- Typeface: [Archivo](https://github.com/Omnibus-Type/Archivo), SIL Open Font License
- Weather forecasts: [Open-Meteo](https://open-meteo.com)

## Licence

The code is MIT. The data and photos keep their own licences. Everything adapted from OpenF1 stays
**CC BY-NC-SA 4.0** (credit, non-commercial, share alike): the files in `frontend/public/data/replay`, the lap-by-lap
positions and qualifying sectors in the race files, and `calendar.json`. Each photo's licence is in its
`credits.json`. So don't put this site behind ads or a paywall.
