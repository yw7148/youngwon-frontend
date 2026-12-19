import legacy from './legacy-static.json' with { type: 'json' }
import latest from './legacy-static-latest.json' with { type: 'json' }

const legacyPaths = new Map<string, {sha256: string; deployment: string}>()
for (const inventory of [legacy, latest]) {
  for (const {path, sha256} of inventory.files) {
    if (legacyPaths.has(path) && legacyPaths.get(path)?.sha256 !== sha256) throw Error('Legacy hash path collision: ' + path)
    legacyPaths.set(path, { sha256, deployment: inventory.deployment })
  }
}
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const config = {
  framework: 'vite',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  installCommand: 'npm ci && npm run build:private',
  functions: {
    'api/server-map-mcp.js': { maxDuration: 5 },
    'api/admin-ui.js': { includeFiles: '.private/admin.js' },
    'api/lab/ethos/rewrite.js': { maxDuration: 40, supportsCancellation: true },
  },
  routes: [
    {
      src: '^(/admin|/workspace|/auth/callback|/admin\\.html)/?$',
      dest: '/admin.html',
      headers: { 'Cache-Control': 'private, no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow' },
      methods: ['GET', 'HEAD'],
    },
    { src: '^/$', dest: '/index.html', methods: ['GET', 'HEAD'] },
    { src: '^/lab/server-map/?$', dest: '/server-map.html', methods: ['GET', 'HEAD'] },
    {
      src: '^(/lab/ethos/?|/ethos\\.html)$',
      dest: '/ethos.html',
      methods: ['GET', 'HEAD'],
      headers: {
        'Content-Security-Policy': "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      },
    },
    { src: '^/lab/serendipity/?$', dest: '/index.html', methods: ['GET', 'HEAD'] },
    { handle: 'filesystem' },
    // Only URLs published before the first OCI cutover use these fallbacks.
    ...[...legacyPaths].map(([path, {deployment}]) => ({
      src: '^/' + escape(path) + '$',
      dest: 'https://assets.youngwon.me/releases/devhub/legacy-' + deployment + '/' + path,
      methods: ['GET', 'HEAD'],
    })),
  ],
}
