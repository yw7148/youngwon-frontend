import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { userPromise } from '../server/user-promise.js'

const env = {
  DEVHUB_PROMISE_AI_ENABLED: 'true',
  DEVHUB_PROMISE_OPENAI_KEY: 'test-only-feature-key',
  DEVHUB_PROMISE_MODEL: 'test-model',
}
const idea = '동네 가게 재고 연결'
const input = { turns: [{ answer: idea, question: '' }], edits: {} }
const field = (value, evidence = [], assumption = '') => ({ value, evidence, assumption })
const output = {
  question: '누가 남은 재고 때문에 어려움을 겪나요?',
  draft: {
    audience: field('동네 가게 운영자', [], '재고를 가진 사람을 가게 운영자로 가정'),
    context: field('재고 연결이 필요함', [idea]),
    change: field(''),
    criterion: field(''),
  },
  remaining: ['대상 사용자', '구체적 검증 조건'],
}
function providerReply(data) {
  return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] }] })
}

async function withServer(env, call, run) {
  const server = createServer((req, res) => userPromise(req, res, env, call))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + server.address().port
  const send = (data = input, headers = {}) => fetch(url + '/api/user-promise', {
    method: 'POST', headers: { origin: env.VERCEL === '1' ? url.replace('http:', 'https:') : url, 'content-type': 'application/json', ...headers }, body: JSON.stringify(data),
  })
  try { await run(url, send) } finally { await new Promise(resolve => server.close(resolve)) }
}

test('missing dedicated config never invokes provider or other app keys', async () => {
  await withServer({ OPENAI_API_KEY: 'foreign', API_SERVER_KEY: 'admin' }, () => assert.fail('unexpected provider call'), async (url, send) => {
    const status = await fetch(url)
    assert.deepEqual(await status.json(), { configured: false })
    assert.equal(status.headers.get('cache-control'), 'no-store')
    const response = await send()
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'unconfigured' })
  })
})

test('dedicated connection sends bounded model-only request with evolving interview context', async () => {
  let n = 0
  const answer = '마감 시간이 지난 빵을 팔고 싶은 동네 빵집'
  const next = { ...output, question: '빵집은 어떤 변화가 생기면 이 서비스가 성공했다고 느낄까요?', draft: { ...output.draft, audience: field('동네 빵집', ['동네 빵집']) } }
  await withServer(env, async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(options.headers.Authorization, 'Bearer ' + env.DEVHUB_PROMISE_OPENAI_KEY)
    const body = JSON.parse(options.body)
    assert.equal(body.model, env.DEVHUB_PROMISE_MODEL)
    assert.equal(body.store, false)
    assert.equal(body.tools, undefined)
    assert.equal(body.max_output_tokens, 2400)
    assert.equal(body.text.format.strict, true)
    const context = JSON.parse(body.input)
    assert.equal(context.turns[0].answer, idea)
    if (n++ === 0) {
      assert.deepEqual(context, input)
      return providerReply(output)
    }
    assert.deepEqual(context, { turns: [{ answer: idea, question: output.question }, { answer, question: '' }], edits: { criterion: '폐기 직전 빵이 실제 주문으로 이어지는지 확인' } })
    return providerReply(next)
  }, async (url, send) => {
    assert.deepEqual(await (await fetch(url)).json(), { configured: true })
    assert.deepEqual(await (await send()).json(), output)
    const result = await send({ turns: [{ answer: idea, question: output.question }, { answer, question: '' }], edits: { criterion: '폐기 직전 빵이 실제 주문으로 이어지는지 확인' } })
    assert.equal(result.status, 200)
    assert.deepEqual(await result.json(), next)
  })
  assert.equal(n, 2)
})

test('invalid input and cross-origin requests rejected before provider', async () => {
  await withServer(env, () => assert.fail('unexpected provider call'), async (url, send) => {
    for (const data of [{ turns: [], edits: {} }, { ...input, model: 'other' }, { ...input, edits: { __bad: 'value' } }, { ...input, turns: Array(11).fill(input.turns[0]) }, { turns: [{answer: 'x'.repeat(1001), question:''}], edits: {} }]) {
      assert.equal((await send(data)).status, 400)
    }
    assert.equal((await send(input, { origin: 'https://other.example' })).status, 403)
    assert.equal((await send(input, { 'sec-fetch-site': 'cross-site' })).status, 403)
    assert.equal((await send(input, { 'content-type': 'text/plain' })).status, 415)
    assert.equal((await fetch(url, { method: 'DELETE' })).status, 405)
  })
})

test('invalid/incomplete/refused model responses and provider failures are never shown as drafts', async () => {
  const replies = [
    providerReply({ ...output, draft: { ...output.draft, context: field('fake', ['사용자가 말하지 않음']) } }),
    providerReply({ ...output, question: '' }),
    Response.json({ status: 'incomplete' }),
    Response.json({ status: 'completed', output: [{ type: 'message', content: [{type: 'refusal'}] }] }),
    new Response('private provider detail', { status: 500 }),
    new Response('private provider detail', { status: 429 }),
  ]
  await withServer(env, async () => replies.shift(), async (_url, send) => {
    for (let i = 0; i < 6; i++) {
      const response = await send()
      assert.equal(response.status, i === 5 ? 429 : 502)
      assert.deepEqual(await response.json(), { error: i === 5 ? 'rate_limit' : 'provider' })
    }
  })
})

const previewModel = 'meta/muse-ember-1.1'
const previewEnv = {
  VERCEL: '1', VERCEL_ENV: 'preview', DEVHUB_PROMISE_GATEWAY_PREVIEW_MODEL: previewModel,
  AI_GATEWAY_API_KEY: 'test-do-not-use-generic', VERCEL_OIDC_TOKEN: 'test-do-not-use-local',
}
const oidcHeaders = { 'x-vercel-oidc-token': 'test-invocation-token' }
const catalogUrl = 'https://ai-gateway.vercel.sh/v1/models/' + previewModel + '/endpoints'
const endpoint = {
  provider_name: 'meta', tags: ['structured-output'],
  pricing: { prompt: '0', completion: '0', internal_reasoning: '0', input_cache_read: '0', web_search: '0.0025' },
}
const catalog = (endpoints = [endpoint]) => Response.json({ data: { id: previewModel, endpoints } })
const gatewayReply = (model = previewModel, draft = output) => Response.json({
  model, status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(draft) }] }],
})

test('preview OIDC opt-in is fail-closed outside Vercel Preview or without invocation credential', async () => {
  for (const [settings, headers] of [
    [{ ...previewEnv, VERCEL_ENV: 'production' }, oidcHeaders],
    [{ ...previewEnv, VERCEL: undefined }, oidcHeaders],
    [{ ...previewEnv, DEVHUB_PROMISE_GATEWAY_PREVIEW_MODEL: 'another/model' }, oidcHeaders],
    [previewEnv, { Authorization: 'Bearer browser-key' }],
    [{ ...env, ...previewEnv }, {}], // no direct fallback if opt-in cannot be used
  ]) {
    await withServer(settings, () => assert.fail('unexpected provider call'), async (url, send) => {
      assert.deepEqual(await (await fetch(url, { headers })).json(), { configured: false })
      assert.equal((await send(input, headers)).status, 503)
    })
  }
})

test('preview routes only the approved free model; uses per-request OIDC and existing structured schema', async () => {
  let n = 0
  await withServer(previewEnv, async (url, options) => {
    n++
    if (url === catalogUrl) {
      assert.equal(options.headers, undefined)
      return catalog()
    }
    assert.equal(url, 'https://ai-gateway.vercel.sh/v1/responses')
    assert.equal(options.headers.Authorization, 'Bearer ' + (n === 2 ? 'test-invocation-token' : 'test-refreshed-token'))
    const body = JSON.parse(options.body)
    assert.equal(body.model, previewModel)
    assert.equal(body.store, false)
    assert.equal(body.max_output_tokens, 1600)
    assert.equal(body.reasoning.effort, 'minimal')
    assert.deepEqual(body.tools, [])
    assert.equal(body.tool_choice, 'none')
    assert.deepEqual(body.providerOptions.gateway, { only: ['meta'], models: [] })
    assert.equal(body.text.format.strict, true)
    assert.match(body.input[0].content, /한국어 인터뷰 파트너/)
    assert.equal(body.input[0].role, 'system')
    assert.deepEqual(JSON.parse(body.input[1].content), input)
    return gatewayReply()
  }, async (url, send) => {
    assert.deepEqual(await (await fetch(url, { headers: oidcHeaders })).json(), { configured: true })
    assert.deepEqual(await (await send(input, oidcHeaders)).json(), output)
    assert.deepEqual(await (await send(input, { 'x-vercel-oidc-token': 'test-refreshed-token' })).json(), output)
  })
  assert.equal(n, 4)
})

test('preview refuses inference when current endpoint support or zero price is not confirmed', async () => {
  const candidates = [
    catalog([]),
    catalog([{ ...endpoint, pricing: { ...endpoint.pricing, completion: '0.00001' } }]),
    catalog([{ ...endpoint, pricing: { ...endpoint.pricing, internal_reasoning: '0.00001' } }]),
    catalog([{ ...endpoint, tags: [] }]),
    catalog([{ ...endpoint, provider_name: 'other' }]),
    new Response('unavailable', { status: 503 }),
  ]
  await withServer(previewEnv, async (url) => {
    assert.equal(url, catalogUrl)
    return candidates.shift()
  }, async (_url, send) => {
    for (let i = 0; i < 6; i++) {
      const res = await send(input, oidcHeaders)
      assert.equal(res.status, 503)
      assert.deepEqual(await res.json(), { error: 'preview_price' })
    }
  })
})

test('preview rejects unapproved model responses, invented evidence and account failures without leaking upstream data', async () => {
  const responses = [
    gatewayReply('other/model'),
    gatewayReply(previewModel, { ...output, draft: { ...output.draft, context: field('invented', ['없는 근거']) } }),
    Response.json({ error: { code: 'customer_verification_required', message: 'private' } }, { status: 402 }),
    Response.json({ error: { message: 'private' } }, { status: 402 }),
    Response.json({ error: { message: 'private' } }, { status: 403 }),
  ]
  await withServer(previewEnv, async (url) => url === catalogUrl ? catalog() : responses.shift(), async (_url, send) => {
    const expected = [[502, 'provider'], [502, 'provider'], [402, 'gateway_verification'], [402, 'gateway_payment'], [502, 'gateway_access']]
    for (const [status, error] of expected) {
      const res = await send(input, oidcHeaders)
      assert.equal(res.status, status)
      assert.deepEqual(await res.json(), { error })
    }
  })
})
