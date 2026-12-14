import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { createServer as createVite } from 'vite'

const calls = []
const api = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', request.headers.origin ?? '*')
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  response.setHeader('Access-Control-Expose-Headers', 'Retry-After')
  if (request.method === 'OPTIONS') { response.writeHead(204).end(); return }
  assert.equal(request.method, 'POST')
  assert.equal(request.headers.authorization, undefined)
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const call = { response, keywords: JSON.parse(Buffer.concat(chunks).toString()).keywords, closed: false }
  response.on('close', () => { call.closed = true })
  calls.push(call)
})
api.listen(0, '127.0.0.1')
await once(api, 'listening')
process.env.VITE_DEVHUB_SERENDIPITY_GATEWAY_ORIGIN = 'http://127.0.0.1:' + api.address().port

const app = await createVite({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await app.listen()
const browser = await chromium.launch()
let resumeTrends
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
  let heldTrends
  await page.route('**/api/serendipity-trends', async route => {
    if (heldTrends) await heldTrends
    await route.fulfill({ json: {
      sources: [
        { id: 'github', status: 'unavailable' },
        { id: 'geeknews', status: 'fresh', updatedAt: new Date().toISOString(), entries: [
          { keyword: '셀 편집', title: '셀 편집 도구', url: 'https://news.hada.io/topic?id=1' },
          { keyword: '허용하지_않는_단어', title: '잘못된 키워드', url: 'https://news.hada.io/topic?id=2' },
          { keyword: 'localhost', title: '로컬 호스트', url: 'https://news.hada.io/topic?id=3' },
          { keyword: '숨겨진 연락처', title: '문의 010-0000-0000', url: 'https://news.hada.io/topic?id=4' },
        ] },
      ],
    } })
  })

  async function waitUntil(predicate, message) {
    for (let attempt = 0; attempt < 200 && !predicate(); attempt++) await wait(20)
    assert.ok(predicate(), message)
  }

  async function waitForCall(index) {
    await waitUntil(() => calls[index], 'Missing idea request #' + (index + 1))
    return calls[index]
  }

  function reply(call, status, body, headers) {
    call.response.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(body))
  }

  function button(name) {
    return page.getByRole('button', { name, exact: true })
  }

  const idea = page.getByRole('region', { name: '생성된 아이디어' })
  const origin = app.resolvedUrls.local[0]
  async function cardSnapshot() {
    const source = idea.getByRole('link', { name: 'GeekNews · 셀 편집', exact: true })
    return {
      keywords: await page.locator('.ser-sticker > span').allTextContents(),
      title: await idea.getByRole('heading').textContent(),
      description: await idea.locator('p').textContent(),
      model: await idea.locator('.ser-meta small').textContent(),
      source: { url: await source.getAttribute('href'), title: await source.getAttribute('title') },
    }
  }

  const previous = { title: '이전 아이디어', description: '부동산, 철새, 셀 편집으로 만든 첫 장면이에요.', model: 'fixture' }
  const current = { title: '선택한 아이디어', description: '바뀐 단어를 현재 장면에 적용했어요.', model: 'fixture' }
  await page.goto(new URL('/lab/serendipity', origin).href)
  const first = await waitForCall(0)
  assert.deepEqual(first.keywords, ['부동산', '철새', '셀 편집'])
  reply(first, 200, previous)
  await idea.getByRole('heading', { name: previous.title }).waitFor()
  const savedSnapshot = await cardSnapshot()
  assert.deepEqual(savedSnapshot.source, { url: 'https://news.hada.io/topic?id=1', title: '셀 편집 도구' })
  await button('아이디어 보관').click()

  await page.getByRole('button', { name: /트렌드.*공개 작업/ }).click()
  await page.getByText('현재 목록을 불러올 수 없어요.').waitFor()
  for (const invalid of ['허용하지_않는_단어', 'localhost', '숨겨진 연락처']) {
    assert.equal(await button(invalid).count(), 0)
  }
  await button('닫기').click()

  await button('부동산 고정').click()
  await button('다시 섞기').click()
  const superseded = await waitForCall(1)
  await button('다시 섞기').click()
  await button('다시 섞기').click()
  const second = await waitForCall(2)
  await waitUntil(() => superseded.closed, 'Superseded idea never closed its HTTP response')
  const visibleLabels = await page.locator('.ser-sticker > span').allTextContents()
  const cloudLabels = await page.locator('.ser-word > span').allTextContents()
  assert.equal(new Set([...cloudLabels, ...visibleLabels].map(label => label.toLowerCase())).size, cloudLabels.length + 3)
  assert.equal(visibleLabels[0], '부동산')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  // The new request reached the server with no response from the abandoned one.
  reply(superseded, 200, { ...previous, title: '취소된 아이디어' })
  assert.deepEqual(second.keywords, visibleLabels)
  assert.notEqual(await idea.getByRole('heading').textContent(), '취소된 아이디어')
  reply(second, 429, undefined, { 'Retry-After': '3' })
  await idea.getByText('3초 후 다시 시도해 주세요.').waitFor()
  assert.equal(await button('다시 시도').isDisabled(), true)
  await idea.getByText('2초 후 다시 시도해 주세요.').waitFor()
  await idea.getByText('이제 다시 시도할 수 있어요.').waitFor()
  assert.equal(calls.length, 3)
  await button('다시 시도').click()
  const retry = await waitForCall(3)
  assert.deepEqual(retry.keywords, visibleLabels)
  reply(retry, 200, current)
  await idea.getByRole('heading', { name: current.title }).waitFor()
  await button('아이디어 보관').click()
  // The intermediate shuffle states can be visited without replaying their fetches.
  for (let index = 0; index < 3; index++) {
    await button('이전 조합').click()
    assert.notEqual(await idea.getByRole('heading').textContent(), '취소된 아이디어')
  }
  await idea.getByRole('heading', { name: previous.title }).waitFor()
  await button('보관함 열기').click()
  await page.getByRole('dialog').getByRole('button', { name: /^선택한 아이디어/ }).first().click()
  await idea.getByRole('heading', { name: current.title }).waitFor()
  assert.equal(await idea.locator('p').textContent(), current.description)
  assert.equal(calls.length, 4)

  await button('다시 섞기').click()
  const rejected = await waitForCall(4)
  reply(rejected, 400)
  await idea.getByText('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.').waitFor()
  assert.equal(await button('다시 시도').count(), 0)
  await wait(500)
  assert.equal(calls.length, 5)

  await page.evaluate(async () => {
    const { makeIdea } = await import('/src/serendipity/api.ts')
    const words = ['공유 우산', '야시장', '도서관'].map(label => ({ label }))
    const firstSubscriber = new AbortController()
    const secondSubscriber = new AbortController()
    window.sharedIdea = {
      cancel: () => firstSubscriber.abort(),
      first: makeIdea(words, firstSubscriber.signal).catch(error => error.name),
      second: makeIdea([...words].reverse(), secondSubscriber.signal),
    }
  })
  const shared = await waitForCall(5)
  assert.equal(await page.evaluate(async () => {
    window.sharedIdea.cancel()
    return window.sharedIdea.first
  }), 'AbortError')
  await wait(150)
  assert.equal(shared.closed, false)
  assert.equal(calls.length, 6)
  reply(shared, 200, current)
  assert.deepEqual(await page.evaluate(() => window.sharedIdea.second), current)

  const limited = page.evaluate(async () => {
    const { makeIdea } = await import('/src/serendipity/api.ts')
    const words = ['신규 조합', '찰흙', '스티커'].map(label => ({ label }))
    try { await makeIdea(words, new AbortController().signal) }
    catch (error) { return error.retryAt - Date.now() }
  })
  const last = await waitForCall(6)
  reply(last, 429, undefined, { 'Retry-After': '150' })
  assert.ok(await limited > 120_000)
  assert.deepEqual(await page.evaluate(async () => {
    const { makeIdea } = await import('/src/serendipity/api.ts')
    return makeIdea(['공유 우산', '야시장', '도서관'].map(label => ({ label })), new AbortController().signal)
  }), current)
  assert.equal(calls.length, 7)

  const shortCloud = await page.evaluate(async () => {
    const { cloudWithSources, seedWords, workWords } = await import('/src/serendipity/keywords.ts')
    return cloudWithSources([seedWords[0]], [seedWords[0], ...workWords], [], 0)
  })
  assert.deepEqual(shortCloud, [])

  // Restore from browser storage before feeds return on the new page.
  heldTrends = new Promise(resolve => { resumeTrends = resolve })
  await page.reload()
  await button('보관함 열기').click()
  await page.getByRole('dialog').getByRole('button', { name: /^이전 아이디어/ }).first().click()
  await idea.getByRole('heading', { name: previous.title }).waitFor()
  resumeTrends()
  await wait(500)
  assert.deepEqual(await cardSnapshot(), savedSnapshot)
  assert.equal(calls.length, 7)
  console.log('Serendipity browser regression checks passed')
} finally {
  resumeTrends?.()
  await browser.close()
  await app.close()
  api.closeAllConnections()
  await new Promise(resolve => api.close(resolve))
}
