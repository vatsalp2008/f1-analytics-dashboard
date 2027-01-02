# The site

A React app built with Vite. It reads the files in `public/data`, which the scripts in the main folder export, and
needs no server of its own. The [main README](../README.md) says what it does and where the data comes from.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # into dist/
npm run share-picture   # takes public/img/share.jpg, which shared links show, of share/picture.html
npm run lint
npm test           # Vitest: everything that isn't drawing, mostly against the published data
npm run test:e2e   # Playwright: the built site in a real browser
SITE_URL=https://... npm run test:e2e   # the same tests, on a site that's already online
```

| Address | What's there | Where the code is |
| --- | --- | --- |
| `/` | the dashboard, or `/start` on a first visit | `src/dashboard/` |
| `/start`, `/start/:team` | choose a team, then a driver | `src/garage/` |
| `/replay`, `/replay/:season` | choose a race to watch | `src/garage/PickRace.jsx` |
| `/replay/:season/:round` | watch it. `?t=1500&driver=LEC` opens it at a second, behind a car | `src/watch/`, `src/replay/` |
| `/predict`, `/predict/:season` | you against the model: your score, every race, and how good the model is | `src/predict/ModelPage.jsx` |
| `/predict/:season/:round` | call the podium from qualifying, then see the model's call, the race and the score | `src/predict/` |
| `/play/title`, `/play/title/:season` | what if…? Change a season's races and count both championships again. What was changed is in the address: `?count=wins`, or `?11=NOR0` for the 11th race without Norris | `src/play/TitlePage.jsx`, `title.js` |
| `/play/daily`, `/play/daily/:number` | today's puzzle, or an earlier one by its number | `src/play/DailyPage.jsx`, `daily.js` |
| `/credits` | photos, data and licences | `src/pages/Credits.jsx` |
| `/api/news` | the news, from a small Cloudflare worker. The dev server runs the same code | `worker/` |
| `/season/…`, `/race/…` | where seasons and races used to be. Shared links go on to `/predict/…` | `src/App.jsx` |

Cloudflare serves what's in `dist/`. `wrangler.jsonc` has its settings, and `public/_headers` says how long browsers may
keep each kind of file. A file that isn't there answers 404, and any other address opens the site, which sends what it
doesn't know to the dashboard.

The browser tests see the races up to the end of 2026 (`e2e/site.js`), so what they expect stays true as new ones come
in. One of them opens every page with everything there is.

Built with React Router, [GSAP](https://gsap.com) for movement and [three.js](https://threejs.org) for the 3D track,
which is only downloaded by pages that show one.
