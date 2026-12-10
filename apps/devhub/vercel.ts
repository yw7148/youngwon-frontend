// Plain programmatic Vercel configuration; no additional build dependency.
// Only public shell paths are rewritten to OCI. Account/callback traffic
// remains same-origin and is never forwarded to the public CDN.
import { readdirSync, existsSync } from 'node:fs'
import legacy from './legacy-static.json' with { type: 'json' }
import latest from './legacy-static-latest.json' with { type: 'json' }

const releaseId = process.env.VERCEL_DEPLOYMENT_ID
const production = process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'production'
if (production && !/^dpl_[A-Za-z0-9]+$/.test(releaseId ?? '')) throw Error('Missing production deployment identity')
const base = `https://assets.youngwon.me/releases/devhub/${releaseId}`
const legacyPaths = new Map<string, {sha256: string; deployment: string}>()
for (const inventory of [legacy, latest]) {
  for (const {path, sha256} of inventory.files) {
    if (legacyPaths.has(path) && legacyPaths.get(path)?.sha256 !== sha256) throw Error('Legacy hash path collision: ' + path)
    legacyPaths.set(path, { sha256, deployment: inventory.deployment })
  }
}
const promisePath = '/user-promise'
const privatePaths = ['/admin', '/workspace', '/auth/callback']
const privateHeaders = [
  { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
]
const noStore = {
  'cache-control': 'public, max-age=0, must-revalidate',
  'vercel-cdn-cache-control': 'no-store',
  'cdn-cache-control': 'no-store',
}
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function publicPaths(directory = 'public', prefix = ''): string[] {
  if (!existsSync(directory)) return []
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = prefix + '/' + entry.name
    if (entry.isDirectory()) return publicPaths(directory + '/' + entry.name, path)
    if (!entry.isFile() || !/^\/[A-Za-z0-9_./-]+$/.test(path)) throw Error('Unexpected public asset: ' + path)
    return [path]
  })
}

export const config = {
  framework: 'vite',
  buildCommand: 'node ../../scripts/build-static-release.mjs devhub',
  outputDirectory: 'dist',
  installCommand: 'npm ci && npm run build:private',
  functions: {
    'api/admin-ui.js': { includeFiles: '.private/admin.js' },
  },
  ...(production ? {
    routes: [
      // Preserve the private SPA entrypoints and their original cache policy.
      // They serve the same public index, not the gated admin module.
      ...privatePaths.map(path => ({
        src: '^' + escape(path) + '/?$',
        dest: '/index.html',
        headers: Object.fromEntries(privateHeaders.map(({key, value}) => [key, value])),
      })),
      // Before filesystem so the public page is actually served from OCI.
      { src: '^' + escape(promisePath) + '/?$', methods: ['GET', 'HEAD'], dest: base + '/index.html', headers: noStore },
      ...['/', '/index.html', ...publicPaths()].map(path => ({
        src: '^' + escape(path) + '$',
        methods: ['GET', 'HEAD'],
        dest: base + (path === '/' ? '/index.html' : path),
        headers: noStore,
      })),
      { handle: 'filesystem' },
      ...[...legacyPaths].map(([path, {deployment}]) => ({
        src: '^/' + escape(path) + '$',
        dest: 'https://assets.youngwon.me/releases/devhub/legacy-' + deployment + '/' + path,
        methods: ['GET', 'HEAD'],
      })),
    ],
  } : {
    rewrites: [...privatePaths, promisePath].map(source => ({ source, destination: '/index.html' })),
    headers: privatePaths.map(source => ({ source, headers: privateHeaders })),
  }),
}
