import assert from 'node:assert/strict'
import { test } from 'node:test'
import handler from '../api/server-map.js'

async function invoke(url, method = 'GET') {
  const result = { headers: {} }
  await handler({
    url, method,
    headers: { authorization: 'fixture-token', cookie: 'fixture-cookie', origin: 'https://other.example' },
  }, {
    setHeader(name, value) { result.headers[name] = value },
    set statusCode(code) { result.status = code },
    end(body) { result.body = body ? JSON.parse(body) : null },
  })
  return result
}

test('each public probe uses a fixed method and origin without forwarding credentials or bodies', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options })
    return new Response(options.method === 'HEAD' ? null : 'fixture upstream body', {
      headers: { 'content-type': url.endsWith('.xml') ? 'application/xml' : 'application/json' },
    })
  })
  for (const service of ['devhub', 'portfolio', 'blog']) {
    const result = await invoke('/api/server-map?service=' + service)
    assert.equal(result.status, 200)
    assert.equal(result.headers['Cache-Control'], 'no-store')
    assert.equal(result.body.status, 200)
    assert.equal(result.body.outcome, 'ok')
    assert.ok(result.body.durationMs >= 0)
    assert.ok(Number.isFinite(Date.parse(result.body.checkedAt)))
    assert.deepEqual(Object.keys(result.body).sort(), ['checkedAt', 'durationMs', 'outcome', 'status'])
  }
  assert.deepEqual(requests.map(({ url, options }) => [url, options.method]), [
    ['https://devhub-api.youngwon.me/api/public/notes', 'HEAD'],
    ['https://portfolio-api.youngwon.me/api/v1/projects', 'GET'],
    ['https://blog.youngwon.me/rss.xml', 'GET'],
  ])
  for (const { options } of requests) {
    assert.equal(options.headers, undefined)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    assert.ok(options.signal instanceof AbortSignal)
  }
})

test('a probe rejects arbitrary destinations, extra parameters and other methods before making a request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected upstream fetch'))
  for (const query of ['', '?service=https://other.example', '?service=blog&url=https://other.example', '?service=blog&service=devhub']) {
    assert.equal((await invoke('/api/server-map' + query)).status, 400)
  }
  for (const method of ['POST', 'HEAD', 'OPTIONS']) {
    const result = await invoke('/api/server-map?service=blog', method)
    assert.equal(result.status, 405)
    assert.equal(result.headers.Allow, 'GET')
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('upstream errors, invalid content types, denied redirects and timeouts expose only fixed outcomes', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('fixture body', { status: 503 }))
  const url = '/api/server-map?service=blog'
  const unavailable = (await invoke(url)).body
  assert.equal(unavailable.outcome, 'http')
  assert.equal(unavailable.status, 503)
  fetch.mock.mockImplementation(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }))
  assert.equal((await invoke(url)).body.outcome, 'format')
  fetch.mock.mockImplementation(async () => { throw Error('fixture redirect target') })
  assert.equal((await invoke(url)).body.outcome, 'network')
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort())
  assert.equal((await invoke(url)).body.outcome, 'timeout')
})
