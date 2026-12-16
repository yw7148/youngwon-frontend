import { isIP } from 'node:net'
import { Server, createMcpHandler } from '@modelcontextprotocol/server'
import {
  catalogVersion, getArchitecture, getDecisions, getRequestFlow, getService, getVerification,
  mcpPath, requestIds, scopeIds, serviceIds, toolNames,
} from '../src/server-map-starter/catalog.js'

const legacyVersions = ['2025-11-25', '2025-06-18']
const modernVersion = '2026-07-28'
const protocolVersions = [modernVersion, ...legacyVersions]
const maxRequestBytes = 8 * 1024
const maxResultBytes = 32 * 1024
const bodyTimeoutMs = 2500
const windowMs = 60_000
const perInstance = 120
const perClient = 30
const maxConcurrent = 8
const jsonError = (code, message) => ({ jsonrpc: '2.0', id: null, error: { code, message } })
const toolError = () => ({ isError: true, content: [{ type: 'text', text: '이 도구의 허용된 인자와 ID를 사용하세요.' }] })
const privateHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const reject = (status, code, message, headers) =>
  Response.json(jsonError(code, message), { status, headers: { ...privateHeaders, ...headers } })

const tools = {
  get_architecture: { description: '공개 운영 전체의 구성과 네 서비스 (과거 프로젝트 제외).', read: getArchitecture },
  get_service: { description: '서비스 또는 과거 프로젝트의 역할, 의존성, 요청 ID.', key: 'serviceId', ids: serviceIds, read: getService },
  get_request_flow: { description: '한 요청의 공개 경로, 역할, 설계 근거, 검증 기준과 출처.', key: 'requestId', ids: requestIds, read: getRequestFlow },
  get_decisions: { description: '선택 범위에서 확인 가능한 설계 근거와 설명용 모형.', key: 'scopeId', ids: scopeIds, read: getDecisions },
  get_verification: { description: '선택 범위의 공개 계약 또는 합성 검증 기준.', key: 'scopeId', ids: scopeIds, read: getVerification },
}

const descriptors = toolNames.map(name => {
  const { description, key, ids } = tools[name]
  return {
    name, description,
    inputSchema: {
      type: 'object',
      properties: key ? { [key]: { type: 'string', enum: ids } } : {},
      required: key ? [key] : [],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }
})

function createServer() {
  const server = new Server({ name: 'devhub-server-map', version: catalogVersion }, {
    capabilities: { tools: {} },
    logger: {},
    supportedProtocolVersions: legacyVersions,
  })
  server.onerror = () => {}
  server.setRequestHandler('tools/list', ({ params }) =>
    ({ tools: params?.cursor === undefined ? descriptors : [] }))
  server.setRequestHandler('tools/call', ({ params }) => {
    if (!Object.hasOwn(tools, params.name)) return toolError()
    const { read, key, ids } = tools[params.name]
    const args = params.arguments ?? {}
    const count = Object.keys(args).length
    if (key ? count !== 1 || !Object.hasOwn(args, key) || !ids.includes(args[key]) : count !== 0) return toolError()
    const result = read(key ? args[key] : undefined)
    const serialized = JSON.stringify(result)
    // The SDK emits the same document as structured content and text for older hosts.
    if (Buffer.byteLength(JSON.stringify({ structuredContent: result, content: [{ type: 'text', text: serialized }] })) > maxResultBytes) {
      return { isError: true, content: [{ type: 'text', text: '공개 카탈로그 응답이 제한을 초과했습니다.' }] }
    }
    return { structuredContent: result, content: [{ type: 'text', text: serialized }] }
  })
  return server
}

const methods = new Set(['server/discover', 'initialize', 'notifications/initialized', 'ping', 'tools/list', 'tools/call'])

async function readBody(request) {
  const reader = request.body?.getReader()
  if (!reader) return { error: reject(400, -32700, 'Invalid JSON') }
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    void reader.cancel().catch(() => {})
  }, bodyTimeoutMs)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let body = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxRequestBytes) {
        void reader.cancel().catch(() => {})
        return { error: reject(413, -32600, 'Request too large') }
      }
      body += decoder.decode(value, { stream: true })
    }
    if (timedOut) return { error: reject(408, -32600, 'Request body timed out') }
    return { data: JSON.parse(body + decoder.decode()) }
  } catch {
    return { error: reject(400, -32700, 'Invalid JSON') }
  } finally {
    clearTimeout(timer)
    reader.releaseLock()
  }
}

const validObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const rpcId = value => Number.isSafeInteger(value) || (typeof value === 'string' && /^[\x20-\x7e]{1,128}$/.test(value))

function validateMessage(data) {
  if (!validObject(data) || data.jsonrpc !== '2.0' || typeof data.method !== 'string' ||
    Object.keys(data).some(key => !['jsonrpc', 'id', 'method', 'params'].includes(key)) ||
    (data.params !== undefined && !validObject(data.params)) ||
    (data.method === 'notifications/initialized' ? data.id !== undefined : !rpcId(data.id))) {
    return reject(400, -32600, 'Invalid request')
  }
  if (!methods.has(data.method)) {
    return Response.json({ ...jsonError(-32601, 'Method not found'), id: data.id }, { status: 404, headers: privateHeaders })
  }
  return null
}

const headerMismatchMessage = 'MCP headers do not match the request'

function isVersionDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

function protocolVersionError(data, header) {
  const declared = data.params?._meta?.['io.modelcontextprotocol/protocolVersion']
  const headerIsDate = isVersionDate(header)
  const id = data.id ?? null
  // Compare valid modern version fields before checking whether either revision is supported.
  if (headerIsDate && header !== declared && isVersionDate(declared)) {
    return Response.json({ ...jsonError(-32020, headerMismatchMessage), id }, { status: 400, headers: privateHeaders })
  }
  if (headerIsDate && header === declared && !protocolVersions.includes(header)) {
    return Response.json({
      jsonrpc: '2.0', id,
      error: {
        code: -32022,
        message: 'Unsupported protocol version',
        data: { requested: header, supported: protocolVersions },
      },
    }, { status: 400, headers: privateHeaders })
  }
  // The legacy SDK would otherwise default to the batch-capable 2025-03-26 revision.
  if (header === null ? !['initialize', 'server/discover'].includes(data.method) && declared === undefined
    : !protocolVersions.includes(header)) {
    return Response.json({ ...jsonError(-32602, 'Invalid protocol version'), id }, { status: 400, headers: privateHeaders })
  }
  return null
}

async function safeResponse(response) {
  if (response.status === 400) {
    // Modern SDK errors can include client-supplied header values in diagnostic text.
    // Keep transport codes and fixed messages for these SDK validation errors.
    const { error, id } = await response.json()
    const messages = {
      [-32020]: headerMismatchMessage,
      [-32602]: 'Invalid parameters',
      [-32600]: 'Invalid request',
      [-32700]: 'Invalid JSON',
    }
    const code = Object.hasOwn(messages, error?.code) ? error.code : -32600
    return Response.json({
      jsonrpc: '2.0',
      id: rpcId(id) ? id : null,
      error: { code, message: messages[code] },
    }, { status: 400, headers: privateHeaders })
  }
  return new Response(response.body, {
    status: response.status,
    headers: { ...Object.fromEntries(response.headers), ...privateHeaders },
  })
}

function limiter(now) {
  let started = now()
  let count = 0
  const clients = new Map()
  return address => {
    const time = now()
    if (time - started >= windowMs) {
      started = time
      count = 0
      clients.clear()
    }
    const clientCount = address ? clients.get(address) ?? 0 : 0
    if (count >= perInstance || clientCount >= perClient) return String(Math.ceil((started + windowMs - time) / 1000))
    count++
    if (address) clients.set(address, clientCount + 1)
    return null
  }
}

export function createPublicMapMcp({ origins = [], allowLoopback = false, clientAddress = () => null, now = () => performance.now() } = {}) {
  const allowedOrigins = new Set(origins)
  const handler = createMcpHandler(createServer, {
    legacy: 'stateless', responseMode: 'json', maxRequestBodySize: maxRequestBytes,
    logger: {}, onerror() {},
  })
  const admit = limiter(now)
  let active = 0

  return async function fetch(request) {
    const url = new URL(request.url)
    const origin = request.headers.get('origin')
    const loopback = allowLoopback && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (origin !== null && (origin !== url.origin || (!allowedOrigins.has(origin) && !loopback))) {
      return reject(403, -32600, 'Origin not allowed')
    }
    if (url.pathname !== mcpPath || url.search) return reject(404, -32600, 'Endpoint not found')
    if (request.method !== 'POST') return reject(405, -32600, 'Method not allowed', { Allow: 'POST' })

    const retry = admit(clientAddress(request))
    if (retry || active >= maxConcurrent) return reject(429, -32000, 'Try again later', { 'Retry-After': retry ?? '1' })
    if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i.test(request.headers.get('content-type') ?? '') ||
      ![null, 'identity'].includes(request.headers.get('content-encoding'))) return reject(415, -32600, 'Expected JSON')
    const length = request.headers.get('content-length')
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxRequestBytes)) {
      return reject(413, -32600, 'Request too large')
    }

    active++
    try {
      const { data, error } = await readBody(request)
      if (error) return error
      const invalid = validateMessage(data)
      if (invalid) return invalid
      const versionError = protocolVersionError(data, request.headers.get('mcp-protocol-version'))
      if (versionError) return versionError
      // Pass transport headers only. The catalog and SDK never receive cookies or credentials.
      const headers = new Headers()
      for (const name of ['accept', 'content-type', 'mcp-protocol-version', 'mcp-method', 'mcp-name']) {
        const value = request.headers.get(name)
        if (value) headers.set(name, value)
      }
      const transportRequest = new Request(request.url, { method: 'POST', headers, signal: request.signal })
      const response = await handler.fetch(transportRequest, { parsedBody: data })
      return await safeResponse(response)
    } catch {
      return reject(500, -32603, 'Internal error')
    } finally {
      active--
    }
  }
}

export function vercelClientAddress(request) {
  const address = request.headers.get('x-forwarded-for')
  return address && isIP(address) ? address : null
}
