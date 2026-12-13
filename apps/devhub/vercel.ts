import legacy from './legacy-static.json' with { type: 'json' }
import latest from './legacy-static-latest.json' with { type: 'json' }

const legacyPaths = new Map<string, {sha256: string; deployment: string}>()
for (const inventory of [legacy, latest]) {
  for (const {path, sha256} of inventory.files) {
    if (legacyPaths.has(path) && legacyPaths.get(path)?.sha256 !== sha256) throw Error('Legacy hash path collision: ' + path)
    legacyPaths.set(path, { sha256, deployment: inventory.deployment })
  }
}
const privatePaths = ['/admin', '/workspace', '/auth/callback']
const privateHeaders = [
  { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
]
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const config = {
  framework: 'vite',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  installCommand: 'npm ci && npm run build:private',
  functions: {
    'api/admin-ui.js': { includeFiles: '.private/admin.js' },
  },
  routes: [
    ...privatePaths.map(path => ({
      src: '^' + escape(path) + '/?$',
      dest: '/index.html',
      headers: Object.fromEntries(privateHeaders.map(({key, value}) => [key, value])),
    })),
    { src: '^/$', dest: '/index.html', methods: ['GET', 'HEAD'] },
    { handle: 'filesystem' },
    // Only URLs published before the first OCI cutover use these fallbacks.
    ...[...legacyPaths].map(([path, {deployment}]) => ({
      src: '^/' + escape(path) + '$',
      dest: 'https://assets.youngwon.me/releases/devhub/legacy-' + deployment + '/' + path,
      methods: ['GET', 'HEAD'],
    })),
  ],
}
