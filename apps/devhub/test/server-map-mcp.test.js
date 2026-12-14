import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { toNodeHandler } from '@modelcontextprotocol/node'
import productionHandler from '../api/server-map-mcp.js'
import { createPublicMapMcp, vercelClientAddress } from '../server/server-map-mcp.js'
import {
  callsForScope, getArchitecture, getDecisions, getRequestFlow, getScope, getService, getVerification,
  mcpPath, requestIds, scopeForSelection, scopeIds, serviceIds, toolNames,
} from '../src/server-map-starter/catalog.js'
import { buildGuide, connectionFor, validBackendLabel } from '../src/server-map-starter/guide.ts'

const site = 'https://devhub.youngwon.me'
const marker = 'private-input-example'
const settings = { scopeId: 'request:devhub', cloud: 'aws', runtime: 'kubernetes', backend: 'spring', customBackend: '' }
const invoke = {
  get_architecture: () => getArchitecture(),
  get_service: ({ serviceId }) => getService(serviceId),
  get_request_flow: ({ requestId }) => getRequestFlow(requestId),
  get_decisions: ({ scopeId }) => getDecisions(scopeId),
  get_verification: ({ scopeId }) => getVerification(scopeId),
}

function post(body = { jsonrpc: '2.0', id: 1, method: 'ping' }, extra = {}, url = site + mcpPath) {
  return new Request(url, {
    method: 'POST',
    headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json', 'mcp-protocol-version': '2025-11-25', ...extra },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

test('map selections, MCP plans, catalog decisions and Markdown have identical boundaries', () => {
  assert.equal(scopeForSelection(null, null), 'operations')
  assert.deepEqual(getArchitecture().serviceIds, ['devhub', 'portfolio', 'blog', 'auth'])
  for (const serviceId of serviceIds) assert.equal(scopeForSelection(serviceId, null), 'service:' + serviceId)
  for (const requestId of requestIds) {
    const { serviceId } = getRequestFlow(requestId)
    assert.equal(scopeForSelection(serviceId, requestId), 'request:' + requestId)
    assert.ok(getService(serviceId).requestIds.includes(requestId))
  }
  for (const scopeId of scopeIds) {
    const { markdown, prompt } = buildGuide({ ...settings, scopeId }, site + mcpPath)
    const scope = getScope(scopeId)
    for (const flow of scope.flows) {
      assert.ok(markdown.includes(flow.decision))
      assert.ok(markdown.includes(flow.verification))
      if (flow.observation) assert.ok(markdown.includes('공개 실측 — ' + flow.observation))
      for (const source of flow.sources) assert.ok(markdown.includes(source))
    }
    assert.deepEqual(prompt.split('\n').filter(line => line.startsWith('- get_')), callsForScope(scopeId)
      .map(({ name, arguments: args }) => '- ' + name + ' ' + JSON.stringify(args)))
    assert.deepEqual(callsForScope(scopeId).filter(c => c.name === 'get_request_flow').map(c => c.arguments.requestId), scope.flows.map(f => f.id))
    assert.deepEqual(getDecisions(scopeId).decisions.map(d => d.requestId), scope.flows.map(f => f.id))
    assert.deepEqual(getVerification(scopeId).scenarios.map(s => s.requestId), scope.flows.map(f => f.id))
  }
  assert.ok(getScope('service:danjine').flows.every(flow => flow.kind === 'synthetic' && flow.path === null))
  assert.ok(getScope('service:concert-reservation').flows.every(flow => flow.kind === 'practice' && flow.path === null))
})

test('AWS and local guides share public case and differ in actionable deployment, cost and verification', () => {
  const remote = buildGuide(settings, site + mcpPath)
  const local = buildGuide({ ...settings, cloud: 'local', runtime: 'compose', backend: 'node' }, site + mcpPath)
  assert.equal(remote.markdown.split('## 선택한 환경')[0], local.markdown.split('## 선택한 환경')[0])
  assert.match(remote.markdown, /VPC[\s\S]*Ingress[\s\S]*MockMvc[\s\S]*NAT/)
  assert.doesNotMatch(remote.prompt, /홈 클러스터|이중 게이트웨이/)
  assert.match(local.markdown, /루프백[\s\S]*내부 브리지[\s\S]*node:test[\s\S]*유료 리소스 없이/)
  assert.doesNotMatch(local.prompt, /EKS|AWS|NAT/)
  assert.match(local.prompt, /명시적 동의를 기다리세요/)
  assert.equal(validBackendLabel('  ASP.NET Core  '), true)
  for (const invalid of ['', 'no\ncommand', 'https://example.test', 'x'.repeat(41), 'a`b', 'a<script>']) {
    assert.equal(buildGuide({ ...settings, backend: 'custom', customBackend: invalid }, site + mcpPath), null)
  }
  assert.equal(connectionFor(new URL(site)).environment, '운영')
  const preview = connectionFor(new URL('https://example.vercel.app'))
  assert.equal(preview.environment, '프리뷰')
  assert.match(preview.access, /클라이언트도 접근 권한[\s\S]*Markdown/)
  assert.equal(connectionFor(new URL('http://127.0.0.1:5173')).environment, '로컬')
})

test('AWS and GCP Compose budget only single-VM resources while Kubernetes prices selected managed services separately', () => {
  for (const [cloud, managed, vm] of [['aws', 'EKS', 'EC2'], ['gcp', 'GKE', 'Compute Engine']]) {
    const expense = (runtime) => buildGuide({ ...settings, cloud, runtime }, site + mcpPath).markdown
      .split('\n').find(line => line.startsWith('- **비용**'))
    assert.match(expense('compose'), new RegExp(vm))
    assert.doesNotMatch(expense('compose'), /EKS|GKE|NAT|로드밸런서|제어 영역/)
    assert.match(expense('kubernetes'), new RegExp(managed + '.*선택하면'))
  }
  const flow = getRequestFlow('devhub')
  assert.match(flow.observation, /HEAD의 HTTP 200과 JSON Content-Type[\s\S]*내부 홉과 저장소는 관찰 범위 밖/)
  assert.match(flow.route.join(' '), /내부 경로 모형/)
  assert.equal(getRequestFlow('seatConflict').observation, null)
  assert.equal(getRequestFlow('residentCheck').observation, null)
})

test('public function validates origin, route, methods, encoding, body size and RPC methods', async () => {
  const handler = productionHandler.fetch
  for (const origin of ['https://devhub.youngwon.me.evil.example', 'https://example.test', 'null']) {
    assert.equal((await handler(post(undefined, { origin }))).status, 403)
  }
  assert.equal((await handler(post(undefined, { origin: site }))).status, 200)
  assert.equal((await handler(post(undefined, { origin: site }, 'https://example.test' + mcpPath))).status, 403)
  assert.equal((await handler(post(undefined, {}, site + mcpPath + '?unexpected=1'))).status, 404)
  for (const method of ['GET', 'PUT', 'DELETE', 'OPTIONS', 'HEAD']) {
    const response = await handler(new Request(site + mcpPath, { method }))
    assert.equal(response.status, 405, method)
    assert.equal(response.headers.get('allow'), 'POST')
    assert.equal(response.headers.get('access-control-allow-origin'), null)
  }
  assert.equal((await handler(post(undefined, { 'content-type': 'text/plain' }))).status, 415)
  assert.equal((await handler(post(undefined, { 'content-encoding': 'gzip' }))).status, 415)
  assert.equal((await handler(post(undefined, { 'content-length': '8193' }))).status, 413)
  assert.equal((await handler(post('a'.repeat(8193)))).status, 413)
  for (const body of ['[{}]', '{', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', injected: marker })]) {
    const response = await handler(post(body))
    assert.equal(response.status, 400)
    assert.doesNotMatch(await response.text(), new RegExp(marker))
  }
  for (const method of ['resources/read', 'prompts/get', 'subscriptions/listen', 'logging/setLevel', marker]) {
    const response = await handler(post({ jsonrpc: '2.0', id: 2, method }))
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), { jsonrpc: '2.0', id: 2, error: { code: -32601, message: 'Method not found' } })
  }
})

test('modern header and envelope errors keep MCP error codes without reflecting caller data', async () => {
  const handler = createPublicMapMcp()
  const version = '2026-07-28'
  const meta = {
    'io.modelcontextprotocol/protocolVersion': version,
    'io.modelcontextprotocol/clientCapabilities': {},
  }
  const message = { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_architecture', _meta: meta } }
  const headers = { 'mcp-method': message.method, 'mcp-name': message.params.name, 'mcp-protocol-version': version }
  const withVersion = declared => ({ ...message, params: { ...message.params, _meta: {
    ...meta, 'io.modelcontextprotocol/protocolVersion': declared,
  } } })
  const unsupportedVersion = '2030-01-01'
  for (const [input, received] of [
    [message, { ...headers, 'mcp-protocol-version': unsupportedVersion }],
    [withVersion(unsupportedVersion), headers],
    [message, { ...headers, 'mcp-protocol-version': '2025-11-25' }],
    [withVersion('2025-11-25'), headers],
    [message, { ...headers, 'mcp-method': marker }],
    [message, { ...headers, 'mcp-name': marker }],
    [{ ...message, params: { ...message.params, name: marker } }, headers],
    [{ ...message, params: { ...message.params, _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': marker } } }, headers],
  ]) {
    const response = await handler(post(input, received))
    assert.equal(response.status, 400)
    assert.deepEqual(await response.json(), {
      jsonrpc: '2.0', id: 4, error: { code: -32020, message: 'MCP headers do not match the request' },
    })
  }
  const missingHeader = post(message, headers)
  missingHeader.headers.delete('mcp-protocol-version')
  const missing = await handler(missingHeader)
  assert.equal(missing.status, 400)
  assert.equal((await missing.json()).error.code, -32020)

  const unsupported = await handler(post(withVersion(unsupportedVersion),
    { ...headers, 'mcp-protocol-version': unsupportedVersion }))
  assert.equal(unsupported.status, 400)
  const { error } = await unsupported.json()
  assert.equal(error.code, -32022)
  assert.deepEqual(error.data, { requested: '2030-01-01', supported: ['2026-07-28', '2025-11-25', '2025-06-18'] })
  for (const [input, received] of [
    [withVersion(undefined), headers],
    [message, { ...headers, 'mcp-protocol-version': marker }],
    ...[marker, '2030-02-30'].map(value => [withVersion(value), { ...headers, 'mcp-protocol-version': value }]),
  ]) {
    const response = await handler(post(input, received))
    assert.equal(response.status, 400)
    const body = await response.text()
    assert.equal(JSON.parse(body).error.code, -32602)
    assert.ok(!body.includes(received['mcp-protocol-version']))
  }
})

test('legacy initialize negotiates away from the batch-capable revision and batches remain rejected', async () => {
  const handler = createPublicMapMcp()
  const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'legacy-fixture', version: '1' },
  } }
  const initialized = await handler(new Request(site + mcpPath, {
    method: 'POST', headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
    body: JSON.stringify(init),
  }))
  assert.equal(initialized.status, 200)
  assert.match(await initialized.text(), /"protocolVersion":"2025-11-25"/)
  const ping = { jsonrpc: '2.0', id: 2, method: 'ping' }
  const obsolete = await handler(post(ping, { 'mcp-protocol-version': '2025-03-26' }))
  assert.equal(obsolete.status, 400)
  const batch = await handler(post([ping, { jsonrpc: '2.0', id: 3, method: 'tools/list' }]))
  assert.equal(batch.status, 400)
  assert.equal((await batch.json()).error.code, -32600)
  const missingVersion = new Request(site + mcpPath, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ping),
  })
  assert.equal((await handler(missingVersion)).status, 400)
})

test('address, warm-instance and simultaneous-body limits bound work and reset', async () => {
  let clock = 100
  const handler = createPublicMapMcp({ now: () => clock, clientAddress: vercelClientAddress })
  const address = { 'x-forwarded-for': '192.0.2.1' }
  for (let i = 0; i < 30; i++) {
    const response = await handler(post(undefined, address))
    assert.equal(response.status, 200)
    await response.text()
  }
  const throttled = await handler(post(undefined, address))
  assert.equal(throttled.status, 429)
  assert.equal(throttled.headers.get('retry-after'), '60')
  for (let i = 0; i < 90; i++) {
    const response = await handler(post())
    assert.equal(response.status, 200)
    await response.text()
  }
  assert.equal((await handler(post())).status, 429)
  clock += 60_000
  assert.equal((await handler(post(undefined, address))).status, 200)

  const streams = Array.from({ length: 8 }, makeStream)
  const active = streams.map(({ stream }) => handler(new Request(site + mcpPath, {
    method: 'POST', body: stream, duplex: 'half', headers: { 'content-type': 'application/json' },
  })))
  assert.equal((await handler(post())).status, 429)
  for (const { controller } of streams) controller.close()
  await Promise.all(active)
})

test('a complete JSON prefix with a stalled body cannot take a request slot indefinitely', async () => {
  const handler = createPublicMapMcp()
  const { stream, controller } = makeStream()
  controller.enqueue(new TextEncoder().encode(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })))
  const response = await handler(new Request(site + mcpPath, {
    method: 'POST', body: stream, duplex: 'half', headers: { 'content-type': 'application/json' },
  }))
  assert.equal(response.status, 408)
  assert.equal((await handler(post())).status, 200)
})

function makeStream() {
  let controller
  const stream = new ReadableStream({ start(value) { controller = value } })
  return { stream, controller }
}

for (const mode of ['modern', 'legacy']) {
  test('official SDK client over TCP serves all ' + mode + ' tools from the same static catalog', async t => {
    const app = createPublicMapMcp()
    const http = createServer(toNodeHandler({ fetch: app }))
    http.listen(0, '127.0.0.1')
    await once(http, 'listening')
    const url = new URL(mcpPath, 'http://127.0.0.1:' + http.address().port)
    const client = new Client({ name: 'catalog-integration', version: '1' }, {
      versionNegotiation: { mode: mode === 'modern' ? { pin: '2026-07-28' } : 'legacy' },
    })
    const wire = []
    const transport = new StreamableHTTPClientTransport(url, { fetch: (input, options) => {
      if (typeof options?.body === 'string') wire.push(JSON.parse(options.body))
      return fetch(input, options)
    } })
    t.after(async () => { await client.close(); http.closeAllConnections(); http.close() })
    await client.connect(transport)
    assert.equal(client.getProtocolEra(), mode)
    assert.equal(client.getServerVersion().name, 'devhub-server-map')
    assert.deepEqual(Object.keys(client.getServerCapabilities()), ['tools'])
    assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), toolNames)
    const scenarios = ['operations', 'service:concert-reservation', 'service:danjine', 'request:devhub']
    const seen = new Set()
    for (const scopeId of scenarios) {
      for (const call of callsForScope(scopeId)) {
        const key = JSON.stringify(call)
        if (seen.has(key)) continue
        seen.add(key)
        const result = await client.callTool(call)
        assert.equal(result.isError, undefined)
        assert.deepEqual(result.structuredContent, invoke[call.name](call.arguments))
        assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent)
        assert.ok(Buffer.byteLength(JSON.stringify(result)) < 32 * 1024)
        assert.doesNotMatch(JSON.stringify(result), /localhost|127\.0\.0\.1|\.internal|\.svc\.cluster\.local|Bearer |\/api\/tasks|\/mcp\b|Ethos|Hermes/i)
      }
    }
    for (const call of [
      { name: 'get_request_flow', arguments: { requestId: marker } },
      { name: 'get_request_flow', arguments: { requestId: 'devhub', url: marker } },
      { name: 'get_service', arguments: { serviceId: '__proto__' } },
      { name: 'get_verification', arguments: { scopeId: 'request:*' } },
      { name: 'get_decisions', arguments: { scopeId: 1 } },
      { name: 'get_architecture', arguments: { anything: marker } },
      { name: marker, arguments: {} },
    ]) {
      const result = await client.callTool(call)
      assert.equal(result.isError, true)
      assert.doesNotMatch(JSON.stringify(result), new RegExp(marker))
      assert.equal(result.structuredContent, undefined)
    }
    assert.equal(wire[0].method, mode === 'modern' ? 'server/discover' : 'initialize')
    if (mode === 'modern') {
      assert.equal(wire.find(message => message.method === 'tools/list').params._meta['io.modelcontextprotocol/protocolVersion'], '2026-07-28')
      assert.equal(wire.some(message => message.method === 'initialize'), false)
    } else {
      assert.equal(wire[0].params.protocolVersion, '2025-11-25')
      assert.equal(wire.some(message => message.method === 'notifications/initialized'), true)
    }
  })
}
