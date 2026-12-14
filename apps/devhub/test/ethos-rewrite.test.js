import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { rewriteEthos } from '../server/ethos-rewrite.js'
import { rewritePath } from '../src/ethos/contract.mjs'

const env = {
  ETHOS_REWRITE_URL: 'https://ethos.example.test/api/rewrite',
  ETHOS_SERVICE_TOKEN: '01'.repeat(32),
  ETHOS_CLIENT_HMAC_KEY: '02'.repeat(32),
}
const ip = '192.0.2.10'
const contrast = { keyword: '공개 선택권', prompt: '공개 선택권 말고 실험실로 바꿔줘' }
const noChange = { keyword: '자율성', prompt: '자율성' }

async function serve(t, fetchUpstream, options = {}) {
  let origin
  const server = createServer((req, res) => rewriteEthos(req, res, { origin, ip, env, fetchUpstream, ...options }))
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
    calls.push([url.href, options])
    const { prompt } = JSON.parse(options.body)
    return Response.json({ keyword: prompt === noChange.prompt ? '자율성' : '실험실', source: 'qwen' })
  })
  for (const [input, keyword] of [[contrast, '실험실'], [noChange, '자율성']]) {
    const response = await request({
      body: JSON.stringify(input),
      headers: { authorization: 'fixture-client', cookie: 'fixture=1', 'x-ethos-client': 'override', 'x-forwarded-for': '192.0.2.20' },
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
    { env: { ...env, ETHOS_REWRITE_URL: 'https://ethos.example.test/api/rewrite?x=y' } },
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

test('upstream failures, invalid model results and excessive bodies fail closed without retry', async t => {
  const replies = [
    [() => new Response('fixture upstream error', { status: 429, headers: { 'retry-after': '7' } }), 429, '7'],
    [() => new Response('fixture upstream error', { status: 503, headers: { 'retry-after': '10000' } }), 503, null],
    [() => new Response('fixture timeout', { status: 504 }), 504, null],
    [() => Response.redirect('https://another.example.test'), 502, null],
    [() => Response.json({ keyword: '실험실', source: 'fixture' }), 502, null],
    [() => Response.json({ keyword: '자율성', source: 'qwen' }), 502, null],
    [() => Response.json({ keyword: '실험실', source: 'qwen', extra: 'x'.repeat(1024) }), 502, null],
    [() => { throw new Error('fixture connection error') }, 502, null],
  ]
  let calls = 0
  const request = await serve(t, async () => replies[calls++][0]())
  for (const [, status, retry] of replies) {
    const response = await request()
    assert.equal(response.status, status)
    assert.equal(response.headers.get('retry-after'), retry)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), { error: 'Ethos AI가 바꾸지 못했어요. 다시 보내 주세요.' })
  }
  assert.equal(calls, replies.length)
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
