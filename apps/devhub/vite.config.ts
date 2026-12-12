import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { resolve } from 'node:path'
import { adminUI } from './server/admin-ui.js'

export default defineConfig(({ mode }) => {
  const { VITE_DEVHUB_API_ORIGIN } = loadEnv(mode, process.cwd())
  return {
    base: process.env.ASSET_RELEASE_BASE ? process.env.ASSET_RELEASE_BASE + '/' : '/',
    plugins: [
      react(),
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
    server: {
      port: 5173,
      strictPort: true,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/**', '**/.private/**', '**/server/**', '**/api/admin-ui.js'] },
      proxy: { '/api': 'http://127.0.0.1:8081' },
    },
  }
})
