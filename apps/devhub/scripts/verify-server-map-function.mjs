import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { toNodeHandler } from '@modelcontextprotocol/node'

assert.equal(process.versions.node.split('.')[0], '24', 'Run the standalone function on Node 24')
const artifact = process.argv[2]
const workspace = fileURLToPath(new URL('../../..', import.meta.url))
const funcPath = 'functions/api/server-map-mcp.func'
const toolCalls = [
  { name: 'get_architecture', arguments: {} },
  { name: 'get_service', arguments: { serviceId: 'devhub' } },
  { name: 'get_request_flow', arguments: { requestId: 'devhub' } },
  { name: 'get_decisions', arguments: { scopeId: 'request:devhub' } },
  { name: 'get_verification', arguments: { scopeId: 'request:devhub' } },
]

async function standaloneBuild(buildRoot) {
  const checkout = join(buildRoot, 'checkout')
  const globalConfig = join(buildRoot, 'cli-config')
  const archive = join(buildRoot, 'source.tar')
  await mkdir(checkout)
  await mkdir(globalConfig)
  execFileSync('git', ['archive', '--format=tar', '--output', archive, 'HEAD'], { cwd: workspace })
  execFileSync('tar', ['-xf', archive, '-C', checkout])
  const configDir = join(checkout, '.vercel')
  await mkdir(configDir)
  // A standalone build can use local project metadata without linking or accessing any account.
  await writeFile(join(configDir, 'project.json'), JSON.stringify({
    orgId: 'team_local_server_map_fixture',
    projectId: 'prj_local_server_map_fixture',
    projectName: 'devhub-server-map-fixture',
    settings: {
      rootDirectory: 'apps/devhub', nodeVersion: '24.x', framework: 'vite',
      buildCommand: 'npm run build', installCommand: 'npm ci && npm run build:private', outputDirectory: 'dist',
    },
  }))
  await writeFile(join(configDir, '.env.preview.local'), '')
  const env = { ...process.env, VERCEL_TELEMETRY_DISABLED: '1' }
  delete env.VERCEL_TOKEN
  delete env.VERCEL_ORG_ID
  delete env.VERCEL_PROJECT_ID
  execFileSync('npm', ['exec', '--yes', '--package=vercel@68.9.0', '--', 'vercel', 'build', '--standalone',
    '--cwd', checkout, '--global-config', globalConfig], { cwd: checkout, stdio: 'inherit', env })
  const output = join(configDir, 'output')
  const manifest = JSON.parse(await readFile(join(output, 'config.json'), 'utf8'))
  assert.equal(manifest.version, 3)
  assert.ok(manifest.routes.some(route => route.dest === '/server-map.html'))
  assert.ok(manifest.routes.some(route => route.handle === 'filesystem'))
  return join(output, funcPath)
}

const buildRoot = await mkdtemp(join(tmpdir(), 'devhub-map-build-'))
const isolate = await mkdtemp(join(tmpdir(), 'devhub-map-function-'))
let http
try {
  const source = artifact ? resolve(artifact) : await standaloneBuild(buildRoot)
  const standalone = join(isolate, 'server-map-mcp.func')
  await cp(source, standalone, { recursive: true, verbatimSymlinks: true })
  const root = await realpath(standalone)
  for (const file of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!file.isSymbolicLink()) continue
    const target = relative(root, await realpath(join(file.parentPath, file.name)))
    assert.ok(!isAbsolute(target) && target !== '..' && !target.startsWith('..' + sep), 'Function link escapes its bundle')
  }
  const manifest = JSON.parse(await readFile(join(standalone, '.vc-config.json'), 'utf8'))
  assert.equal(manifest.runtime, 'nodejs24.x')
  assert.equal(manifest.maxDuration, 5)
  assert.equal(manifest.handler, 'apps/devhub/api/server-map-mcp.js')
  // Import from the isolated function files. Node module resolution cannot use the checkout.
  const { default: endpoint } = await import(pathToFileURL(join(standalone, manifest.handler)))
  http = createServer(toNodeHandler(endpoint))
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const url = new URL('/api/server-map-mcp', 'http://127.0.0.1:' + http.address().port)
  const clients = [
    { version: '2026-07-28', modern: true, sdk: { Client, StreamableHTTPClientTransport }, package: 'client 2.5.0' },
    { version: '2025-11-25', modern: false, sdk: { Client, StreamableHTTPClientTransport }, package: 'client 2.5.0' },
    { version: '2025-06-18', modern: false, sdk: { Client, StreamableHTTPClientTransport }, package: 'client 2.5.0' },
  ]
  const legacyRoot = process.env.DEVHUB_MAP_LEGACY_SDK_ROOT
  if (legacyRoot) {
    const load = createRequire(join(resolve(legacyRoot), 'package.json'))
    const name = '@modelcontextprotocol/sdk'
    assert.equal(load(name + '/types.js').LATEST_PROTOCOL_VERSION, '2025-11-25')
    clients.push({
      version: '2025-11-25', modern: false,
      sdk: { ...load(name + '/client/index.js'), ...load(name + '/client/streamableHttp.js') },
      package: 'separate legacy SDK',
    })
  }
  let reference
  const runResults = []
  for (const { version, modern, sdk, package: packageName } of clients) {
    const wire = []
    const client = new sdk.Client({ name: 'standalone-map-regression', version: '1' },
      modern ? { versionNegotiation: { mode: { pin: version } } } : { supportedProtocolVersions: [version] })
    try {
      await client.connect(new sdk.StreamableHTTPClientTransport(url, { fetch: async (input, options) => {
        const message = typeof options?.body === 'string' ? JSON.parse(options.body) : null
        const response = await fetch(input, options)
        if (message) {
          const type = response.headers.get('content-type')?.split(';')[0]
          const entry = { method: message.method, status: response.status, type, version: new Headers(options.headers).get('mcp-protocol-version') }
          if (message.method === 'initialize') {
            const reply = await response.clone().text()
            entry.negotiated = JSON.parse(type === 'text/event-stream' ? reply.split('\n').find(line => line.startsWith('data:')).slice(5) : reply).result.protocolVersion
          }
          wire.push(entry)
        }
        return response
      } }))
      assert.equal(wire[0].method, modern ? 'server/discover' : 'initialize')
      assert.equal(wire[0].status, 200)
      assert.equal(wire[0].type, modern ? 'application/json' : 'text/event-stream')
      if (!modern) assert.equal(wire[0].negotiated, version)
      const { tools } = await client.listTools()
      assert.deepEqual(tools.map(tool => tool.name), toolCalls.map(tool => tool.name))
      assert.equal(wire.find(entry => entry.method === 'tools/list').version, version)
      const results = []
      for (const call of toolCalls) {
        const reply = await client.callTool(call)
        assert.equal(reply.isError, undefined)
        const content = JSON.parse(reply.content[0].text)
        assert.deepEqual(reply.structuredContent, content)
        results.push({ ...call, content })
      }
      assert.deepEqual(results[0].content.serviceIds, ['devhub', 'portfolio', 'blog', 'auth'])
      assert.equal(results[1].content.id, 'devhub')
      assert.equal(results[2].content.id, 'devhub')
      assert.match(results[2].content.observation, /HEAD의 HTTP 200/)
      assert.deepEqual(results[3].content.decisions.map(item => item.requestId), ['devhub'])
      assert.deepEqual(results[4].content.scenarios.map(item => item.requestId), ['devhub'])
      if (reference) assert.deepEqual(results, reference)
      else reference = results
      runResults.push({ package: packageName, version, handshake: wire[0], toolRequests: wire.filter(entry => entry.method.startsWith('tools/')) })
      console.log(`${packageName} ${version} · ${wire[0].method} · tools/list and all five tools passed`)
    } finally {
      await client.close()
    }
  }
  const evidence = process.env.DEVHUB_MAP_FUNCTION_EVIDENCE_DIR
  if (evidence) {
    await mkdir(evidence, { recursive: true })
    const destination = await mkdtemp(join(resolve(evidence), 'standalone-'))
    await cp(standalone, join(destination, 'server-map-mcp.func'), { recursive: true, verbatimSymlinks: true })
    await writeFile(join(destination, 'calls.json'), JSON.stringify({ manifest: { runtime: manifest.runtime, handler: manifest.handler, maxDuration: manifest.maxDuration }, runResults, results: reference }, null, 2) + '\n')
    console.log('Verified function and calls:', destination)
  }
} finally {
  if (http) {
    await new Promise(resolve => {
      http.close(resolve)
      http.closeAllConnections()
    })
  }
  await rm(isolate, { recursive: true, force: true })
  await rm(buildRoot, { recursive: true, force: true })
}
