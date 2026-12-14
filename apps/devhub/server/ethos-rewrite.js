import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { rewriteInput, rewriteResult } from '../src/ethos/contract.mjs'

const json = /^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i
const hexKey = /^[a-f0-9]{64}$/
const requestLimit = 2048
const responseLimit = 1024
const safeFailure = 'Ethos AI가 바꾸지 못했어요. 다시 보내 주세요.'
const decoder = new TextDecoder('utf-8', { fatal: true })

function parseJson(bytes) {
  try { return JSON.parse(decoder.decode(bytes)) }
  catch { return null }
}

function settings(env) {
  const { ETHOS_REWRITE_URL, ETHOS_SERVICE_TOKEN, ETHOS_CLIENT_HMAC_KEY } = env
  if (!hexKey.test(ETHOS_SERVICE_TOKEN ?? '') || !hexKey.test(ETHOS_CLIENT_HMAC_KEY ?? '') ||
      ETHOS_SERVICE_TOKEN === ETHOS_CLIENT_HMAC_KEY) return null
  const url = URL.parse(ETHOS_REWRITE_URL ?? '')
  if (!url || url.href !== ETHOS_REWRITE_URL || url.protocol !== 'https:' ||
      url.pathname !== '/api/rewrite' || url.href !== url.origin + '/api/rewrite') return null
  return { url, token: ETHOS_SERVICE_TOKEN, key: Buffer.from(ETHOS_CLIENT_HMAC_KEY, 'hex') }
}

function clientId(ip, key) {
  if (typeof ip !== 'string') return null
  const version = isIP(ip)
  if (!version || ip.includes('%')) return null
  const canonical = version === 4 ? ip : new URL('http://[' + ip + ']/').hostname.slice(1, -1)
  return createHmac('sha256', key).update(canonical).digest('hex')
}

function send(res, status, payload = { error: safeFailure }) {
  if (res.destroyed) return
  res.statusCode = status
  res.end(JSON.stringify(payload))
}

function readRequest(req, signal) {
  return new Promise(resolve => {
    let size = 0
    const chunks = []
    const finish = (status, body) => {
      req.off('data', receive).off('end', end)
      signal.removeEventListener('abort', interrupted)
      resolve({ status, body })
    }
    const interrupted = () => {
      req.resume()
      finish(408)
    }
    const end = () => finish(200, parseJson(Buffer.concat(chunks, size)))
    const receive = chunk => {
      size += chunk.length
      if (size > requestLimit) {
        req.resume()
        finish(413)
        return
      }
      chunks.push(chunk)
    }
    if (signal.aborted || req.readableEnded) return interrupted()
    req.on('data', receive).once('end', end)
    signal.addEventListener('abort', interrupted, { once: true })
  })
}

async function readResponse(response) {
  if (!response.body || !json.test(response.headers.get('content-type') ?? '')) return null
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return parseJson(Buffer.concat(chunks, size))
      size += value.byteLength
      if (size > responseLimit) return null
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
}

export async function rewriteEthos(req, res, {
  origin, ip, env = process.env, fetchUpstream = fetch,
}) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return send(res, 405)
  }
  if (req.headers.origin !== origin ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return send(res, 403)
  if (req.url?.includes('?')) return send(res, 400)
  if (!json.test(req.headers['content-type'] ?? '') ||
      (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity')) return send(res, 415)
  if (Number(req.headers['content-length']) > requestLimit) return send(res, 413)

  const config = settings(env)
  if (!config) return send(res, 503)
  const caller = clientId(ip, config.key)
  if (!caller) return send(res, 503)

  const disconnected = new AbortController()
  const disconnect = () => disconnected.abort()
  req.once('error', disconnect)
  req.once('aborted', disconnect)
  res.once('close', disconnect)
  const upstream = new AbortController()
  try {
    const bodySignal = AbortSignal.any([disconnected.signal, AbortSignal.timeout(2_000)])
    const { body, status } = await readRequest(req, bodySignal)
    if (disconnected.signal.aborted) return
    if (status !== 200) return send(res, status)
    const input = rewriteInput(body)
    if (!input) return send(res, 400)

    const started = performance.now()
    const deadline = AbortSignal.timeout(31_000)
    const signal = AbortSignal.any([disconnected.signal, deadline, upstream.signal])
    const timing = () => {
      res.setHeader('Server-Timing', 'ethos-upstream;dur=' + Math.round(performance.now() - started))
    }
    try {
      const response = await fetchUpstream(config.url, {
        method: 'POST',
        cache: 'no-store',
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
      if (disconnected.signal.aborted) return
      if (response.status === 429 || response.status === 503) {
        const retry = response.headers.get('retry-after') ?? ''
        if (/^\d{1,4}$/.test(retry) && Number(retry) <= 3600) res.setHeader('Retry-After', retry)
        timing()
        return send(res, response.status)
      }
      const result = response.status === 200 ? await readResponse(response) : null
      if (disconnected.signal.aborted) return
      const keyword = rewriteResult(result, input.keyword, input.prompt)
      timing()
      if (!keyword) return send(res, response.status === 504 ? 504 : 502)
      return send(res, 200, { keyword, source: 'qwen' })
    } catch {
      if (disconnected.signal.aborted) return
      timing()
      return send(res, deadline.aborted ? 504 : 502)
    }
  } finally {
    upstream.abort()
    if (disconnected.signal.aborted && !res.destroyed && !res.writableEnded) res.end()
    req.off('error', disconnect)
    req.off('aborted', disconnect)
    res.off('close', disconnect)
  }
}
