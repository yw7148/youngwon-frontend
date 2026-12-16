import react from '@vitejs/plugin-react'
import { toNodeHandler } from '@modelcontextprotocol/node'
import { defineConfig, loadEnv } from 'vite'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { adminUI } from './server/admin-ui.js'
import { serveTrends } from './server/serendipity-trends.js'
import { mcpPath } from './src/server-map-starter/catalog.js'
import { createPublicMapMcp } from './server/server-map-mcp.js'
import { probeServerMap } from './server/server-map-probe.js'
import { serverMapPath } from './src/server-map/path.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'

const adminPath = /^\/(admin|workspace|auth\/callback|admin\.html)\/?$/

function serveAdminPage(file: string, transform?: (html: string) => Promise<string>) {
  return async (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    if (!req.url || !adminPath.test(req.url.split('?')[0]) || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
    try {
      const source = await readFile(file, 'utf8')
      const html = transform ? await transform(source) : source
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Robots-Tag': 'noindex, nofollow',
      }).end(req.method === 'HEAD' ? undefined : html)
    } catch (error) { next(error) }
  }
}

const mapMcp = toNodeHandler({ fetch: createPublicMapMcp({ allowLoopback: true }) })

function serveServerMap(req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) {
  const path = req.url?.split('?')[0]
  if (path === mcpPath) return mapMcp(req, res).catch(next)
  if (path === '/api/server-map') return probeServerMap(req, res).catch(next)
  if ((path === serverMapPath || path === serverMapPath + '/') && (req.method === 'GET' || req.method === 'HEAD')) {
    req.url = '/server-map.html'
  }
  next()
}

export default defineConfig(({ mode }) => {
  const { VITE_DEVHUB_API_ORIGIN } = loadEnv(mode, process.cwd())
  return {
    plugins: [
      {
        name: 'serendipity-trends',
        configureServer(server) {
          server.middlewares.use('/api/serendipity-trends', serveTrends)
        },
        configurePreviewServer(server) {
          server.middlewares.use('/api/serendipity-trends', serveTrends)
        },
      },
      react(),
      {
        name: 'server-map',
        configureServer(server) { server.middlewares.use(serveServerMap) },
        configurePreviewServer(server) { server.middlewares.use(serveServerMap) },
      },
      {
        name: 'admin-page',
        configureServer(server) {
          server.middlewares.use(serveAdminPage(resolve(server.config.root, 'admin.html'), html => server.transformIndexHtml('/admin.html', html)))
        },
        configurePreviewServer(server) {
          server.middlewares.use(serveAdminPage(resolve(server.config.root, server.config.build.outDir, 'admin.html')))
        },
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
      rolldownOptions: { input: ['index.html', 'admin.html', 'server-map.html'] },
    },
    server: {
      port: 5173,
      strictPort: true,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/**', '**/.private/**', '**/server/**', '**/api/admin-ui.js', '**/api/serendipity-trends.js', '**/api/server-map-mcp.js'] },
      proxy: { '/api': 'http://127.0.0.1:8081' },
    },
  }
})
