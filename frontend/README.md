# The site

A React app built with Vite. It reads the files in `public/data`, which the scripts in the main folder export, and
needs no server of its own. The [main README](../README.md) says what it does and where the data comes from.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # into dist/
npm run lint
npm test           # Vitest: everything that isn't drawing, mostly against the published data
npm run test:e2e   # Playwright: the built site in a real browser
```

| Address | What's there | Where the code is |
| --- | --- | --- |
| `/` | the dashboard, or `/start` on a first visit | `src/dashboard/` |
| `/start`, `/start/:team` | choose a team, then a driver | `src/garage/` |
| `/replay`, `/replay/:season` | choose a race to watch | `src/garage/PickRace.jsx` |
| `/replay/:season/:round` | watch it. `?t=1500&driver=LEC` opens it at a second, behind a car | `src/watch/`, `src/replay/` |
| `/race/:season/:round` | call the podium, then see the model's call and the result | `src/pages/RaceFlow.jsx` |
| `/credits` | photos, data and licences | `src/pages/Credits.jsx` |
| `/api/news` | the news, from a small Cloudflare worker. The dev server runs the same code | `worker/` |

Built with React Router, [GSAP](https://gsap.com) for movement and [three.js](https://threejs.org) for the 3D track,
which is only downloaded by pages that show one. The race page still has the earlier design and is the last to use
`motion`, `styles/rosso.css` and `components/rosso/`.
