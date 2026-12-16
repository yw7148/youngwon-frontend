import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { rewriteEthos, rewriteEthosFromNode } from '../server/ethos-rewrite.js'
import { rewritePath } from '../src/ethos/contract.mjs'

const env = {
  ETHOS_REWRITE_URL: 'https://devhub-api.youngwon.me/api/devhub/lab/ethos/rewrite',
  ETHOS_SERVICE_TOKEN: '01'.repeat(32),
  ETHOS_CLIENT_HMAC_KEY: '02'.repeat(32),
}
const ip = '192.0.2.10'
const contrast = { keyword: '공개 선택권', prompt: '공개 선택권 말고 실험실로 바꿔줘' }
const noChange = { keyword: '자율성', prompt: '자율성' }

function sizedResult(keyword, bytes) {
  const payload = JSON.stringify({ keyword, source: 'qwen' })
  const body = payload + ' '.repeat(bytes - Buffer.byteLength(payload))
  return new Response(body, { headers: { 'Content-Type': 'application/json' } })
}

async function serve(t, fetchUpstream, options = {}) {
  let origin
  const server = createServer((req, res) => rewriteEthosFromNode(req, res, { origin, ip, env, fetchUpstream, ...options }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  t.after(() => server.close())
  return ({ body = JSON.stringify(contrast), method = 'POST', headers, path = rewritePath, signal } = {}) => fetch(origin + path, {
    method, signal,
    body: method === 'POST' ? body : undefined,
    headers: { origin, 'content-type': 'application/json', ...headers },
  })
}

test('one fixed HTTPS call uses server credentials and returns only the checked model result', async t => {
  const calls = []
  const request = await serve(t, async (url, options) => {
    calls.push([url, options])
    const { prompt } = JSON.parse(options.body)
    return sizedResult(prompt === noChange.prompt ? '자율성' : '실험실', 1024)
  })
  for (const [input, keyword] of [[contrast, '실험실'], [noChange, '자율성']]) {
    const response = await request({
      body: JSON.stringify(input),
      headers: {
        authorization: 'fixture-client', cookie: 'fixture=1', 'x-ethos-client': 'override',
        'x-forwarded-for': '192.0.2.20', 'x-user-id': 'fixture-user',
        'x-admin-role': 'fixture-admin', 'mcp-session-id': 'fixture-mcp',
      },
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.match(response.headers.get('server-timing'), /^ethos-upstream;dur=\d+$/)
    assert.deepEqual(await response.json(), { keyword, source: 'qwen' })
    const [url, options] = calls.at(-1)
    assert.equal(url, env.ETHOS_REWRITE_URL)
    assert.equal(options.method, 'POST')
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.credentials, 'omit')
    assert.deepEqual(JSON.parse(options.body), input)
    assert.deepEqual(options.headers, {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Cache-Control': 'no-store',
      'Authorization': 'Bearer ' + env.ETHOS_SERVICE_TOKEN,
      'X-Ethos-Client': createHmac('sha256', Buffer.from(env.ETHOS_CLIENT_HMAC_KEY, 'hex')).update(ip).digest('hex'),
    })
  }
  assert.equal(calls.length, 2)
})

test('invalid client requests or incomplete service configuration never call upstream', async t => {
  let calls = 0
  const unexpected = () => { calls++ }
  const request = await serve(t, unexpected)
  const cases = [
    [{ method: 'GET' }, 405],
    [{ path: rewritePath + '?sample=1' }, 400],
    [{ headers: { origin: 'https://another.example.test' } }, 403],
    [{ headers: { 'sec-fetch-site': 'cross-site' } }, 403],
    [{ headers: { 'content-type': 'text/plain' } }, 415],
    [{ headers: { 'content-encoding': 'gzip' } }, 415],
    [{ body: '{' }, 400],
    [{ body: JSON.stringify({ ...contrast, keyword: null }) }, 400],
    [{ body: JSON.stringify({ ...contrast, keyword: '아'.repeat(25) }) }, 400],
    [{ body: JSON.stringify({ ...contrast, prompt: '아'.repeat(181) }) }, 400],
    [{ body: JSON.stringify({ ...contrast, pad: '아'.repeat(1000) }) }, 413],
  ]
  for (const [input, status] of cases) {
    const response = await request(input)
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    if (status === 405) assert.equal(response.headers.get('allow'), 'POST')
    assert.deepEqual(Object.keys(await response.json()), ['error'])
  }
  for (const options of [
    { env: {} },
    { env: { ...env, ETHOS_SERVICE_TOKEN: '' } },
    { env: { ...env, ETHOS_CLIENT_HMAC_KEY: '' } },
    { env: { ...env, ETHOS_SERVICE_TOKEN: 'AB'.repeat(32) } },
    { env: { ...env, ETHOS_CLIENT_HMAC_KEY: 'a'.repeat(63) } },
    { env: { ...env, ETHOS_CLIENT_HMAC_KEY: env.ETHOS_SERVICE_TOKEN } },
    { ip: undefined },
    { ip: '192.0.2.10,192.0.2.20' },
  ]) {
    const configured = await serve(t, unexpected, options)
    const response = await configured()
    assert.equal(response.status, 503)
    await response.json()
  }
  assert.equal(calls, 0)
})

test('rejects every noncanonical Gateway destination before fetch', async () => {
  const origin = 'https://devhub.example.test'
  const exact = env.ETHOS_REWRITE_URL
  for (const url of [
    '',
    ' ' + exact,
    exact.toUpperCase(),
    exact + '?',
    exact + '?param=value',
    exact + '#',
    exact + '/',
    exact.replace('/lab/', '/./lab/'),
    exact.replace('/lab/', '/%6cab/'),
    exact.replace('https:', 'http:'),
    exact.replace('.me/', '.me:443/'),
    exact.replace('.me/', '.me:8443/'),
    exact.replace('://', '://user:password@'),
    exact.replace('.me/', '.me.example.test/'),
    exact.replace('devhub-api.youngwon.me', 'localhost'),
    exact.replace('devhub-api.youngwon.me', '127.0.0.1'),
    'https://devhub-api.youngwon.me/api/rewrite',
    'https://devhub-api.youngwon.me/internal/ethos/rewrite',
    'https://ethos.example.test/api/rewrite',
  ]) {
    let called = false
    const response = await rewriteEthos(new Request(origin + rewritePath, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(contrast),
    }), {
      origin, ip, env: { ...env, ETHOS_REWRITE_URL: url },
      fetchUpstream() { called = true },
    })
    assert.equal(called, false, url)
    assert.equal(response.status, 503, url)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(Object.keys(await response.json()), ['error'])
  }
})

test('Web Request bodies remain byte- and time-bounded before upstream configuration', { timeout: 5000 }, async t => {
  const origin = 'https://devhub.example.test'
  const submit = body => rewriteEthos(new Request(origin + rewritePath, {
    method: 'POST',
    duplex: 'half',
    headers: { origin, 'content-type': 'application/json' },
    body,
  }), { origin, env: {} })

  assert.equal((await submit(JSON.stringify(contrast))).status, 503)
  assert.equal((await submit('{}')).status, 400)

  const encoded = new TextEncoder().encode(JSON.stringify(contrast))
  for (const [bytes, status] of [[2048, 503], [2049, 413]]) {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(encoded)
        controller.enqueue(new Uint8Array(bytes - encoded.byteLength).fill(32))
        controller.close()
      },
    })
    assert.equal((await submit(body)).status, status)
  }

  // Keep a handle alive while testing AbortSignal.timeout's unref'ed timer.
  const guard = setTimeout(() => {}, 4_000)
  t.after(() => clearTimeout(guard))
  let canceled = false
  const stalled = new ReadableStream({ cancel() { canceled = true } })
  assert.equal((await submit(stalled)).status, 408)
  assert.equal(canceled, true)
})

test('upstream failures, invalid model results and excessive bodies fail closed without retry', async t => {
  const replies = [
    [() => new Response('fixture invalid input', { status: 400 }), 400, null],
    [() => new Response('fixture input refusal', { status: 422, headers: { 'retry-after': '7' } }), 422, null],
    [() => new Response('fixture unauthorized', { status: 401, headers: { 'www-authenticate': 'Bearer' } }), 502, null],
    [() => new Response('fixture forbidden', { status: 403 }), 502, null],
    [() => new Response('fixture upstream error', { status: 429, headers: { 'retry-after': '7' } }), 429, '7'],
    [() => new Response('fixture model busy', { status: 503, headers: { 'retry-after': '2' } }), 503, '2'],
    [() => new Response('fixture upstream error', { status: 503, headers: { 'retry-after': '3600' } }), 503, '3600'],
    [() => new Response('fixture upstream error', { status: 503, headers: { 'retry-after': '3601' } }), 503, null],
    [() => new Response('fixture upstream error', { status: 429, headers: { 'retry-after': 'Wed, 16 Dec 2026 12:00:00 GMT' } }), 429, null],
    [() => new Response('fixture timeout', { status: 504, headers: { 'retry-after': '3' } }), 504, null],
    [() => Response.redirect('https://another.example.test'), 502, null],
    [() => Response.json({ keyword: '실험실', source: 'fixture' }), 502, null],
    [() => Response.json({ keyword: '자율성', source: 'qwen' }), 502, null],
    [() => sizedResult('실험실', 1025), 502, null],
    [() => { throw new Error('fixture connection error') }, 502, null],
  ]
  let calls = 0
  const request = await serve(t, async () => replies[calls++][0]())
  for (const [, status, retry] of replies) {
    const response = await request()
    assert.equal(response.status, status)
    assert.equal(response.headers.get('retry-after'), retry)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('www-authenticate'), null)
    assert.deepEqual(await response.json(), { error: 'Ethos AI가 바꾸지 못했어요. 다시 보내 주세요.' })
  }
  assert.equal(calls, replies.length)
})

test('the fetch adapter rejects a redirect without a second request', async t => {
  const upstreamPaths = []
  const upstream = createServer((req, res) => {
    upstreamPaths.push(req.url)
    req.resume()
    res.writeHead(307, { Location: '/alternate' }).end()
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  t.after(() => upstream.close())
  const fixtureUrl = 'http://127.0.0.1:' + upstream.address().port + '/fixture'
  const request = await serve(t, (url, options) => {
    assert.equal(url, env.ETHOS_REWRITE_URL)
    return fetch(fixtureUrl, options)
  })
  const response = await request()
  assert.equal(response.status, 502)
  assert.equal(response.headers.get('location'), null)
  assert.deepEqual(upstreamPaths, ['/fixture'])
})

test('disconnecting the browser cancels the in-flight upstream request', { timeout: 5000 }, async t => {
  const entered = Promise.withResolvers()
  const aborted = Promise.withResolvers()
  const request = await serve(t, (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => {
      aborted.resolve()
      reject(signal.reason)
    }, { once: true })
    entered.resolve()
  }))
  const controller = new AbortController()
  const result = assert.rejects(request({ signal: controller.signal }), { name: 'AbortError' })
  await entered.promise
  controller.abort()
  await Promise.all([aborted.promise, result])
})

test('the upstream deadline covers a stalled response body', { timeout: 5000 }, async t => {
  const deadline = new AbortController()
  const timeout = AbortSignal.timeout
  t.mock.method(AbortSignal, 'timeout', ms => ms === 31_000 ? deadline.signal : timeout(ms))
  const started = Promise.withResolvers()
  let canceled = false
  const request = await serve(t, async () => {
    const body = new ReadableStream({
      pull() { started.resolve() },
      cancel() { canceled = true },
    })
    return new Response(body, { headers: { 'content-type': 'application/json' } })
  })
  const response = request()
  await started.promise
  deadline.abort()
  assert.equal((await response).status, 504)
  assert.equal(canceled, true)
})
