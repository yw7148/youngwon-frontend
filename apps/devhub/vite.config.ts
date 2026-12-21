import react from '@vitejs/plugin-react'
import { toNodeHandler } from '@modelcontextprotocol/node'
import { defineConfig, loadEnv } from 'vite'
import { resolve } from 'node:path'
import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { adminUI } from './server/admin-ui.js'
import { serveTrends } from './server/serendipity-trends.js'
import { mcpPath } from './src/server-map-starter/catalog.js'
import { createPublicMapMcp } from './server/server-map-mcp.js'
import { probeServerMap } from './server/server-map-probe.js'
import { rewriteEthosFromNode } from './server/ethos-rewrite.js'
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

function serveEthos(req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) {
  const path = req.url?.split('?')[0]
  if (path === '/api/lab/ethos/rewrite') {
    return rewriteEthosFromNode(req, res, { origin: 'http://' + req.headers.host, env: {} }).catch(next)
  }
  if ((path === '/lab/ethos' || path === '/lab/ethos/') && (req.method === 'GET' || req.method === 'HEAD')) {
    req.url = '/ethos.html'
  }
  next()
}

export default defineConfig(({ mode, command }) => {
  const preferences = readFileSync(new URL('../../packages/site-dock/preferences.js', import.meta.url), 'utf8')
  const fileName = 'assets/site-preferences-' + hash('sha256', preferences).slice(0, 12) + '.js'
  const { VITE_DEVHUB_API_ORIGIN } = loadEnv(mode, process.cwd())
  return {
    plugins: [
      {
        name: 'site-preferences',
        // Ethos permits only same-origin scripts. Block parsing until preferences are applied.
        generateBundle() {
          this.emitFile({ type: 'asset', fileName, source: preferences })
        },
        transformIndexHtml() {
          const script = command === 'build' ? { attrs: { src: '/' + fileName } } : { children: preferences }
          return [{ tag: 'script', ...script, injectTo: 'head-prepend' }]
        },
      },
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
        name: 'ethos',
        config: () => ({ server: { fs: { deny: ['**/api/lab/ethos/rewrite.js'] } } }),
        configureServer(server) { server.middlewares.use(serveEthos) },
        configurePreviewServer(server) { server.middlewares.use(serveEthos) },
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
      modulePreload: { polyfill: false },
      rolldownOptions: { input: ['index.html', 'admin.html', 'server-map.html', 'ethos.html'] },
    },
    server: {
      port: 5173,
      strictPort: true,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/**', '**/.private/**', '**/server/**', '**/api/admin-ui.js', '**/api/serendipity-trends.js', '**/api/server-map-mcp.js'] },
      proxy: { '/api': 'http://127.0.0.1:8081' },
    },
  }
})
