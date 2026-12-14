const targets = new Map([
  ['portfolio', { url: 'https://portfolio-api.youngwon.me/api/v1/projects', method: 'GET', type: /^application\/json(?:\s*;|$)/i }],
  ['blog', { url: 'https://blog.youngwon.me/rss.xml', method: 'GET', type: /^(application\/(rss\+)?xml|text\/xml)(?:\s*;|$)/i }],
  ['devhub', { url: 'https://devhub-api.youngwon.me/api/public/notes', method: 'HEAD', type: /^application\/json(?:\s*;|$)/i }],
])

export async function probeServerMap(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    res.statusCode = 405
    res.end()
    return
  }
  const service = /^\/api\/server-map\?service=([a-z]+)$/.exec(req.url ?? '')?.[1]
  const target = targets.get(service)
  if (!target) {
    res.statusCode = 400
    res.end()
    return
  }

  const signal = AbortSignal.timeout(5000)
  const started = performance.now()
  let outcome
  let status = null
  try {
    const upstream = await fetch(target.url, {
      method: target.method, signal, redirect: 'error', credentials: 'omit', cache: 'no-store',
    })
    status = upstream.status
    outcome = !upstream.ok ? 'http' : target.type.test(upstream.headers.get('content-type') ?? '') ? 'ok' : 'format'
    // The experiment measures response headers. The upstream body never leaves the probe.
    void upstream.body?.cancel().catch(() => {})
  } catch {
    outcome = signal.aborted ? 'timeout' : 'network'
  }

  res.statusCode = 200
  res.end(JSON.stringify({
    outcome, status, durationMs: Math.round(performance.now() - started), checkedAt: new Date().toISOString(),
  }))
}
