import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { resolve } from 'node:path'
import { adminUI } from './server/admin-ui.js'
import { adminHeaders, adminPathPattern } from './admin-routes.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'

const adminPath = new RegExp(adminPathPattern)

function serveAdminPage(req: IncomingMessage, res: ServerResponse, next: () => void) {
  if (req.url && adminPath.test(req.url.split('?')[0])) {
    for (const [name, value] of Object.entries(adminHeaders)) res.setHeader(name, value)
    req.url = '/admin.html'
  }
  next()
}

export default defineConfig(({ mode }) => {
  const { VITE_DEVHUB_API_ORIGIN } = loadEnv(mode, process.cwd())
  return {
    plugins: [
      react(),
      {
        name: 'admin-page',
        configureServer: server => { server.middlewares.use(serveAdminPage) },
        configurePreviewServer: server => { server.middlewares.use(serveAdminPage) },
      },
      {
        name: 'admin-ui-gate',
        configureServer(server) {
          server.middlewares.use('/api/admin-ui', async (req, res) => {
            const result = await adminUI(
              req.method,
              req.headers.authorization,
              VITE_DEVHUB_API_ORIGIN || 'http://127.0.0.1:8081',
              resolve(process.cwd(), '.private/admin.js'),
            )
            for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value)
            res.statusCode = result.status
            res.end(result.body)
          })
        },
      },
    ],
    build: {
      rolldownOptions: { input: ['index.html', 'admin.html'] },
    },
    server: {
      port: 5173,
      strictPort: true,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/**', '**/.private/**', '**/server/**', '**/api/admin-ui.js'] },
      proxy: { '/api': 'http://127.0.0.1:8081' },
    },
  }
})
