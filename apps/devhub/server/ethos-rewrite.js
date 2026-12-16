import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { rewriteInput, rewriteResult } from '../src/ethos/contract.mjs'

const gatewayRewriteUrl = 'https://devhub-api.youngwon.me/api/devhub/lab/ethos/rewrite'
const json = /^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i
const hexKey = /^[a-f0-9]{64}$/
const requestLimit = 2048
const responseLimit = 1024
const publicUpstreamErrors = new Set([400, 408, 413, 415, 422, 429, 503, 504])
const safeFailure = 'Ethos AI가 바꾸지 못했어요. 다시 보내 주세요.'
const decoder = new TextDecoder('utf-8', { fatal: true })

function parseJson(bytes) {
  try { return JSON.parse(decoder.decode(bytes)) }
  catch { return null }
}

function settings(env) {
  const { ETHOS_REWRITE_URL, ETHOS_SERVICE_TOKEN, ETHOS_CLIENT_HMAC_KEY } = env
  if (ETHOS_REWRITE_URL !== gatewayRewriteUrl ||
      !hexKey.test(ETHOS_SERVICE_TOKEN ?? '') || !hexKey.test(ETHOS_CLIENT_HMAC_KEY ?? '') ||
      ETHOS_SERVICE_TOKEN === ETHOS_CLIENT_HMAC_KEY) return null
  return { token: ETHOS_SERVICE_TOKEN, key: Buffer.from(ETHOS_CLIENT_HMAC_KEY, 'hex') }
}

function clientId(ip, key) {
  if (typeof ip !== 'string') return null
  const version = isIP(ip)
  if (!version || ip.includes('%')) return null
  const canonical = version === 4 ? ip : new URL('http://[' + ip + ']/').hostname.slice(1, -1)
  return createHmac('sha256', key).update(canonical).digest('hex')
}

async function readJson(body, limit, signal) {
  if (!body) return { status: 400 }
  const reader = body.getReader()
  const cancel = () => { void reader.cancel().catch(() => {}) }
  const chunks = []
  let size = 0
  signal.addEventListener('abort', cancel, { once: true })
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read()
      if (signal.aborted) break
      if (done) return { status: 200, data: parseJson(Buffer.concat(chunks, size)) }
      size += value.byteLength
      if (size > limit) return { status: 413 }
      chunks.push(value)
    }
    return { status: 408 }
  } catch {
    return { status: signal.aborted ? 408 : 400 }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    reader.releaseLock()
  }
}

export async function rewriteEthos(request, { origin, ip, env = process.env, fetchUpstream = fetch }) {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  const send = (status, payload = { error: safeFailure }) => Response.json(payload, { status, headers })

  if (request.method !== 'POST') {
    headers.set('Allow', 'POST')
    return send(405)
  }
  const site = request.headers.get('sec-fetch-site')
  if (request.headers.get('origin') !== origin || (site && site !== 'same-origin')) return send(403)
  if (request.url.includes('?')) return send(400)
  const encoding = request.headers.get('content-encoding')
  if (!json.test(request.headers.get('content-type') ?? '') || (encoding && encoding !== 'identity')) return send(415)
  if (Number(request.headers.get('content-length')) > requestLimit) return send(413)

  const bodySignal = AbortSignal.any([request.signal, AbortSignal.timeout(2_000)])
  const { data, status } = await readJson(request.body, requestLimit, bodySignal)
  if (request.signal.aborted) return send(499)
  if (status !== 200) return send(status)
  const input = rewriteInput(data)
  if (!input) return send(400)

  const config = settings(env)
  if (!config) return send(503)
  const caller = clientId(ip, config.key)
  if (!caller) return send(503)

  const started = performance.now()
  const deadline = AbortSignal.timeout(31_000)
  const upstream = new AbortController()
  const signal = AbortSignal.any([request.signal, deadline, upstream.signal])
  const finish = (status, payload) => {
    headers.set('Server-Timing', 'ethos-upstream;dur=' + Math.round(performance.now() - started))
    return send(status, payload)
  }
  try {
    const response = await fetchUpstream(gatewayRewriteUrl, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Cache-Control': 'no-store',
        'Authorization': 'Bearer ' + config.token,
        'X-Ethos-Client': caller,
      },
      body: JSON.stringify(input),
    })
    if (request.signal.aborted) return send(499)
    if (publicUpstreamErrors.has(response.status)) {
      if (response.status === 429 || response.status === 503) {
        const retry = response.headers.get('retry-after') ?? ''
        if (/^\d{1,4}$/.test(retry) && Number(retry) <= 3600) headers.set('Retry-After', retry)
      }
      return finish(response.status)
    }
    if (response.status !== 200 || !json.test(response.headers.get('content-type') ?? '')) return finish(502)

    const { data: result } = await readJson(response.body, responseLimit, signal)
    if (request.signal.aborted) return send(499)
    if (deadline.aborted) return finish(504)
    const keyword = rewriteResult(result, input.keyword, input.prompt)
    return keyword ? finish(200, { keyword, source: 'qwen' }) : finish(502)
  } catch {
    if (request.signal.aborted) return send(499)
    return finish(deadline.aborted ? 504 : 502)
  } finally {
    upstream.abort()
  }
}

// Vite and the local HTTP fixture use Node streams. Vercel supplies its own Web Request.
export async function rewriteEthosFromNode(req, res, options) {
  const disconnected = new AbortController()
  const disconnect = () => disconnected.abort()
  req.once('error', disconnect)
  req.once('aborted', disconnect)
  res.once('close', disconnect)
  try {
    const request = new Request(new URL(req.url, options.origin), {
      method: req.method,
      headers: req.headers,
      signal: disconnected.signal,
      ...(req.method === 'POST' ? { body: req.iterator({ destroyOnReturn: false }), duplex: 'half' } : {}),
    })
    const response = await rewriteEthos(request, options)
    const body = Buffer.from(await response.arrayBuffer())
    if (!res.destroyed) res.writeHead(response.status, Object.fromEntries(response.headers)).end(body)
  } finally {
    req.off('error', disconnect)
    req.off('aborted', disconnect)
    res.off('close', disconnect)
  }
}
