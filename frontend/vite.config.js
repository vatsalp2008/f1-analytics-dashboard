import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import worker from './worker/index.js'

/** Answer /api with the Cloudflare worker's own code, so the news also works in `npm run dev` and `npm run preview`. */
function api() {
  let at
  const serve = ({ middlewares }) => {
    middlewares.use(async (req, res, next) => {
      if (!req.url.startsWith(at)) return next()
      const answer = await worker.fetch(new Request(`http://localhost/api/${req.url.slice(at.length)}`, { method: req.method }), process.env)
      res.writeHead(answer.status, Object.fromEntries(answer.headers))
      res.end(await answer.text())
    })
  }
  return {
    name: 'api',
    configResolved: ({ base }) => { at = `${base}api/` },
    configureServer: serve,
    configurePreviewServer: serve,
  }
}

// https://vite.dev/config/
// BASE_PATH lets the GitHub Pages build serve from /<repo>/ while dev stays at /.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react(), api()],
  test: {
    globals: true,
    environment: 'node',
    include: ['{src,worker}/**/*.test.{js,jsx}'],
  },
})
