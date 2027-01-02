import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import worker from './worker/index.js'

/** Answer /api with the Cloudflare worker's own code, so the news also works in `npm run dev` and `npm run preview`. */
function serveApi({ middlewares }) {
  middlewares.use(async (req, res, next) => {
    if (!req.url.startsWith('/api/')) return next()
    const answer = await worker.fetch(new Request(`http://localhost${req.url}`, { method: req.method }), process.env)
    res.writeHead(answer.status, Object.fromEntries(answer.headers))
    res.end(await answer.text())
  })
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), { name: 'api', configureServer: serveApi, configurePreviewServer: serveApi }],
  test: {
    globals: true,
    environment: 'node',
    include: ['{src,worker}/**/*.test.{js,jsx}'],
  },
})
