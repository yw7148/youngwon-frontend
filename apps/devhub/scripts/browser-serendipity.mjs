import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium, devices, webkit } from 'playwright'
import { createServer as createVite } from 'vite'
import prepared from '../src/serendipity/prepared-ideas.json' with { type: 'json' }
import { preparedKey } from '../src/serendipity/prepared-format.js'

const calls = []
let frontendOrigin
const api = createServer(async (request, response) => {
  if (!frontendOrigin || request.headers.origin !== frontendOrigin) { response.writeHead(403).end(); return }
  response.setHeader('Access-Control-Allow-Origin', frontendOrigin)
  response.setHeader('Access-Control-Allow-Credentials', 'true')
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  response.setHeader('Access-Control-Expose-Headers', 'Retry-After')
  if (request.method === 'OPTIONS') { response.writeHead(204).end(); return }
  assert.equal(request.method, 'POST')
  assert.equal(request.headers.authorization, undefined)
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const call = { response, keywords: JSON.parse(Buffer.concat(chunks).toString()).keywords, cookie: request.headers.cookie, closed: false }
  response.on('close', () => { call.closed = true })
  calls.push(call)
})
api.listen(0, '127.0.0.1')
await once(api, 'listening')
process.env.VITE_DEVHUB_SERENDIPITY_GATEWAY_ORIGIN = 'http://127.0.0.1:' + api.address().port

const app = await createVite({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await app.listen()
frontendOrigin = new URL(app.resolvedUrls.local[0]).origin
const mobileWebKit = process.argv.includes('--webkit')
const browser = await (mobileWebKit ? webkit : chromium).launch()
let resumeTrends
try {
  const page = await browser.newPage(mobileWebKit ? devices['iPhone 13'] : { viewport: { width: 1440, height: 900 } })
  await page.addInitScript(() => {
    const key = 'devhub.serendipity.shelf.v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([{
      words: ['사진', '커플', '게임'].map(label => ({ label, kind: 'general' })),
      idea: { title: '저장된 조합', description: '사진을 골라 함께 게임 장면을 되돌아봐요.', model: 'fixture' },
    }]))
  })
  let includeVideo = true
  let heldTrends = new Promise(resolve => { resumeTrends = resolve })
  await page.route('**/api/serendipity-trends', async route => {
    if (heldTrends) await heldTrends
    await route.fulfill({ json: {
      sources: [
        { id: 'github', status: 'unavailable' },
        { id: 'geeknews', status: 'fresh', updatedAt: new Date().toISOString(), entries: [
          { keyword: '셀 편집', title: '셀 편집 도구', url: 'https://news.hada.io/topic?id=1' },
          { keyword: '작업 기록', title: '작업 기록 도구', url: 'https://news.hada.io/topic?id=5' },
          ...(includeVideo ? [{ keyword: '영상 편집', title: '영상 편집 도구', url: 'https://news.hada.io/topic?id=6' }] : []),
          { keyword: '허용하지_않는_단어', title: '잘못된 키워드', url: 'https://news.hada.io/topic?id=2' },
          { keyword: 'localhost', title: '로컬 호스트', url: 'https://news.hada.io/topic?id=3' },
          { keyword: '숨겨진 연락처', title: '문의 010-0000-0000', url: 'https://news.hada.io/topic?id=4' },
        ] },
      ],
    } })
  })

  async function waitUntil(predicate, message) {
    for (let attempt = 0; attempt < 250 && !predicate(); attempt++) await wait(20)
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
  const idea = page.getByRole('region', { name: '아이디어' })
  const heading = idea.getByRole('heading')
  const url = new URL('/lab/serendipity', app.resolvedUrls.local[0]).href
  const stickers = page.locator('.ser-sticker > span')
  const previous = { title: '이전 아이디어', description: '교체한 세 단어를 순서대로 골랐어요.', model: 'fixture' }
  const current = { title: '선택한 아이디어', description: '바뀐 단어를 현재 장면에 적용했어요.', model: 'fixture' }
  async function inspectSources(assertions) {
    await button('출처 보기').click()
    try { return await assertions(page.getByRole('dialog')) }
    finally { await button('닫기').click() }
  }
  async function cardSnapshot() {
    const sources = await button('출처 보기').count()
      ? await inspectSources(dialog => dialog.getByRole('link').evaluateAll(links => links.map(link => [link.href, link.title])))
      : []
    return {
      keywords: await stickers.allTextContents(),
      title: await heading.textContent(),
      description: await idea.locator('p').textContent(),
      sources,
    }
  }
  async function drawUntil(title) {
    if (await heading.textContent() === title) return
    // Leave one known card in the recommendation cycle for focused interaction tests.
    const selected = prepared.find(entry => entry.title === title)
    assert.ok(selected)
    await page.evaluate(({ selectedKey, keys }) => {
      const key = 'devhub.serendipity.prepared.v3'
      const previous = JSON.parse(localStorage.getItem(key) ?? '{}')
      localStorage.setItem(key, JSON.stringify({
        seen: keys.filter(candidate => candidate !== selectedKey), recent: [],
        revision: (previous.revision ?? 0) + 1,
      }))
    }, { selectedKey: preparedKey(selected.words), keys: prepared.map(entry => preparedKey(entry.words)) })
    await button('다시 섞기').click()
    await idea.getByRole('heading', { name: title, exact: true }).waitFor()
  }
  async function searchAndReplace(keyword, index) {
    await button('키워드 찾기').click()
    await page.getByRole('searchbox').fill(keyword)
    await button(keyword).click()
    await page.locator('.ser-replace button').nth(index).click()
  }

  await page.goto(url)
  await idea.locator('.ser-meta .ser-next').waitFor()
  // The development entry wraps the app in React StrictMode.
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('devhub.serendipity.prepared.v3')).revision), 1)
  const first = await cardSnapshot()
  const titles = new Set([first.title])
  for (let index = 0; index < 10; index++) {
    const before = await heading.textContent()
    await button('다시 섞기').click()
    await page.waitForFunction(title => document.querySelector('.ser-idea h2')?.textContent !== title, before)
    titles.add(await heading.textContent())
  }
  assert.equal(titles.size, 11)
  const beforeTrends = await cardSnapshot()
  resumeTrends()
  heldTrends = undefined
  await page.locator('.ser-word').filter({ hasText: /^(셀 편집|작업 기록|영상 편집)$/ }).waitFor()
  assert.deepEqual(await cardSnapshot(), beforeTrends)
  await wait(500)
  assert.equal(calls.length, 0)
  await page.getByRole('button', { name: /트렌드.*공개 작업/ }).click()
  await page.getByText('현재 목록을 불러올 수 없어요.').waitFor()
  for (const invalid of ['허용하지_않는_단어', 'localhost', '숨겨진 연락처']) {
    assert.equal(await button(invalid).count(), 0)
  }
  await button('닫기').click()

  await drawUntil('오늘의 짐, 둘이 드는 정원')
  await searchAndReplace('공기계', 1)
  await idea.getByRole('heading', { name: '둘만의 숨등' }).waitFor()
  assert.deepEqual(await stickers.allTextContents(), ['커플', '공기계', '힐링'])
  await button('아이디어 보관').click()
  const archived = await cardSnapshot()
  // Lock toggles keep the source and text. The prepared result needs no fetch.
  await button('공기계 고정').click()
  assert.deepEqual(await cardSnapshot(), archived)
  await wait(400)
  assert.equal(calls.length, 0)

  await drawUntil('오늘의 짐, 둘이 드는 정원')
  await searchAndReplace('사진', 2)
  await idea.getByRole('heading', { name: '저장된 조합' }).waitFor()
  assert.deepEqual(await stickers.allTextContents(), ['커플', '게임', '사진'])
  assert.equal(await button('사진 고정').getAttribute('aria-pressed'), 'true')
  await button('보관함 열기').click()
  await page.getByRole('dialog').getByRole('button', { name: /^저장된 조합 .* × / }).click()
  assert.deepEqual(await stickers.allTextContents(), ['사진', '커플', '게임'])
  await page.goBack()
  assert.deepEqual(await stickers.allTextContents(), ['커플', '게임', '사진'])
  assert.equal(await button('사진 고정').getAttribute('aria-pressed'), 'true')
  await page.goBack()
  await idea.getByRole('heading', { name: '오늘의 짐, 둘이 드는 정원' }).waitFor()

  await drawUntil('달빛이 흐른 순간의 전시 영상')
  await searchAndReplace('영상 편집', 2)
  assert.doesNotMatch(await idea.textContent(), /Qwen3|초안 · 편집/)
  assert.equal(await idea.getByRole('link').count(), 0)
  await inspectSources(async dialog => {
    assert.equal(await dialog.getByRole('link', { name: /영상 편집 도구/ }).getAttribute('href'), 'https://news.hada.io/topic?id=6')
    assert.equal(await dialog.getByRole('link', { name: /heygen-com/ }).getAttribute('href'), 'https://github.com/heygen-com/hyperframes')
    assert.ok(await dialog.getByText('선택한 단어 출처').isVisible())
    assert.ok(await dialog.getByText('아이디어 원래 출처').isVisible())
  })

  await drawUntil('철새가 찍은 매물')
  await searchAndReplace('영상 편집', 2)
  await idea.getByRole('heading', { name: '철새가 고르는 집' }).waitFor()
  assert.deepEqual(await stickers.allTextContents(), ['부동산', '철새', '영상 편집'])
  assert.equal(await button('영상 편집 고정').getAttribute('aria-pressed'), 'true')
  await inspectSources(async dialog => {
    assert.equal(await dialog.getByRole('link', { name: /영상 편집 도구/ }).getAttribute('href'), 'https://news.hada.io/topic?id=6')
    assert.equal(await dialog.getByText('아이디어 원래 출처').count(), 0)
  })
  await button('아이디어 보관').click()
  await page.goBack()
  await idea.getByRole('heading', { name: '철새가 찍은 매물' }).waitFor()

  await drawUntil('철새가 고르는 집')
  await button('부동산 고정').click()
  const land = await cardSnapshot()
  await wait(400)
  assert.deepEqual(await cardSnapshot(), land)
  assert.equal(calls.length, 0)
  await button('다시 섞기').click()
  const superseded = await waitForCall(0)
  assert.equal(superseded.keywords[0], '부동산')
  const replacementLabel = superseded.keywords.includes('셀 편집') ? '작업 기록' : '셀 편집'
  await searchAndReplace(replacementLabel, 2)
  const replacement = await waitForCall(1)
  await waitUntil(() => superseded.closed, 'Superseded idea never closed its HTTP response')
  const visibleLabels = await stickers.allTextContents()
  const cloudLabels = await page.locator('.ser-word > span').allTextContents()
  assert.equal(new Set([...cloudLabels, ...visibleLabels].map(label => label.toLowerCase())).size, cloudLabels.length + 3)
  assert.deepEqual(replacement.keywords, visibleLabels)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  reply(superseded, 200, { ...previous, title: '취소된 아이디어' })
  reply(replacement, 429, undefined, { 'Retry-After': '3' })
  await page.getByLabel('새 아이디어 생성 제한').getByText(/남은 시간 \d초/).waitFor()
  assert.equal(await button('다시 시도').isDisabled(), true)
  await idea.getByText('이제 다시 시도할 수 있어요.').waitFor()
  assert.equal(calls.length, 2)
  await button('다시 시도').click()
  const retry = await waitForCall(2)
  assert.deepEqual(retry.keywords, visibleLabels)
  reply(retry, 503)
  await idea.getByText('지금은 아이디어를 완성하지 못했어요.').waitFor()
  await button('다시 시도').click()
  const recovery = await waitForCall(3)
  assert.deepEqual(recovery.keywords, visibleLabels)
  reply(recovery, 200, current)
  await idea.getByRole('heading', { name: current.title }).waitFor()
  await button('아이디어 보관').click()
  const stored = await cardSnapshot()
  assert.deepEqual(stored.sources.at(-1), [
    'https://news.hada.io/topic?id=' + (replacementLabel === '셀 편집' ? 1 : 5), replacementLabel + ' 도구',
  ])

  await button('이전 조합').click()
  await idea.getByRole('heading', { name: '생성이 중단됐어요' }).waitFor()
  await page.goBack()
  await idea.getByRole('heading', { name: '철새가 고르는 집' }).waitFor()
  assert.deepEqual(await cardSnapshot(), land)
  await page.goForward()
  await idea.getByRole('heading', { name: '생성이 중단됐어요' }).waitFor()
  await page.goForward()
  await idea.getByRole('heading', { name: current.title }).waitFor()
  assert.deepEqual(await cardSnapshot(), stored)
  assert.equal(calls.length, 4)

  await searchAndReplace(visibleLabels.includes('도서관') ? '스티커' : '도서관', 1)
  const rejected = await waitForCall(4)
  reply(rejected, 400)
  await idea.getByText('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.').waitFor()
  assert.equal(await button('다시 시도').count(), 0)
  await page.goBack()
  await idea.getByRole('heading', { name: current.title }).waitFor()
  await searchAndReplace(rejected.keywords[1], 1)
  await idea.getByText('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.').waitFor()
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
    const words = ['공유 우산', '야시장', '도서관'].map(label => ({ label }))
    return makeIdea(words, new AbortController().signal)
  }), current)
  assert.equal(calls.length, 7)

  const shortCloud = await page.evaluate(async () => {
    const { cloudWithSources, generalWords, workWords } = await import('/src/serendipity/keywords.ts')
    return cloudWithSources([generalWords[0]], [generalWords[0], ...workWords], [], 0)
  })
  assert.deepEqual(shortCloud, [])

  heldTrends = new Promise(resolve => { resumeTrends = resolve })
  await page.reload()
  await idea.locator('.ser-meta .ser-next').waitFor()
  await button('보관함 열기').click()
  await page.getByRole('dialog').getByRole('button', { name: /^선택한 아이디어 .* × / }).click()
  await idea.getByRole('heading', { name: current.title }).waitFor()
  assert.deepEqual(await cardSnapshot(), stored)
  resumeTrends()
  await wait(500)
  assert.deepEqual(await cardSnapshot(), stored)
  assert.equal(calls.length, 7)
  assert.ok(await page.getByLabel('새 아이디어 생성 제한').isVisible())
  await page.clock.setFixedTime(new Date(await page.evaluate(() => Date.now()) + 151_000))
  await page.getByLabel('새 아이디어 생성 제한').waitFor({ state: 'hidden' })
  await button('보관함 열기').click()
  await page.getByRole('dialog').getByRole('button', { name: /^철새가 고르는 집 .* × / }).click()
  await inspectSources(async dialog => {
    assert.equal(await dialog.getByRole('link', { name: /영상 편집 도구/ }).getAttribute('href'), 'https://news.hada.io/topic?id=6')
  })
  await button('보관함 열기').click()
  await page.getByRole('dialog').getByRole('button', { name: /^둘만의 숨등 .* × / }).click()
  await searchAndReplace('카메라', 2)
  const abandoned = await waitForCall(7)
  await page.goBack()
  await idea.getByRole('heading', { name: '둘만의 숨등' }).waitFor()
  await waitUntil(() => abandoned.closed, 'The abandoned idea is still open')
  await searchAndReplace('카메라', 2)
  await idea.getByRole('heading', { name: '생성이 중단됐어요' }).waitFor()
  assert.equal(await button('다시 시도').isEnabled(), true)
  await wait(500)
  assert.equal(calls.length, 8)

  // A source-only selection kept the in-flight request. The 400 still
  // applies when going back to the same combination's earlier source.
  includeVideo = false
  await page.reload()
  await button('작업 기록 선택').or(button('셀 편집 선택')).waitFor()
  await drawUntil('철새가 고르는 집')
  await searchAndReplace('카메라', 1)
  const sourceChange = await waitForCall(8)
  includeVideo = true
  const refresh = page.waitForResponse(response => response.url().endsWith('/api/serendipity-trends') && response.ok())
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await refresh
  await searchAndReplace('영상 편집', 2)
  await inspectSources(dialog => dialog.getByRole('link', { name: /영상 편집 도구/ }).waitFor())
  assert.equal(sourceChange.closed, false)
  reply(sourceChange, 400)
  await idea.getByText('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.').waitFor()
  await page.goBack()
  assert.equal(await button('출처 보기').count(), 0)
  assert.equal(await idea.getByText('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.').count(), 1)
  assert.equal(await button('다시 시도').count(), 0)
  await wait(500)
  assert.equal(calls.length, 9)

  await searchAndReplace('조명', 1)
  const unconfirmed = await waitForCall(9)
  assert.equal(unconfirmed.cookie, undefined)
  reply(unconfirmed, 428, {}, {
    'Set-Cookie': 'devhub-serendipity-local=synthetic; Max-Age=2592000; Path=/api/devhub/lab/serendipity/; HttpOnly; SameSite=Strict',
  })
  await idea.getByRole('heading', { name: '쿠키 확인이 필요해요' }).waitFor()
  await wait(500)
  assert.equal(calls.length, 10)
  await button('생성 계속하기').evaluate(element => { element.click(); element.click() })
  const confirmed = await waitForCall(10)
  assert.equal(confirmed.cookie, 'devhub-serendipity-local=synthetic')
  const serverTime = new Date('2026-12-01T03:04:05Z')
  await page.clock.setFixedTime(serverTime)
  const monthSeconds = 2_678_400
  reply(confirmed, 429, {}, { 'Retry-After': String(monthSeconds) })
  const limit = page.getByLabel('새 아이디어 생성 제한')
  await limit.getByText(/남은 시간 31일 0초/).waitFor()
  assert.equal(await limit.locator('time').getAttribute('datetime'), new Date(+serverTime + 1000 * monthSeconds).toISOString())
  assert.ok(await limit.locator('time').isVisible())
  assert.match(await limit.locator('time').textContent(), /12:04:05/)
  assert.match(await limit.locator('time').textContent(), /한국 시간/)
  assert.equal(await limit.getByText(/남은 시간/).getAttribute('aria-live'), 'off')
  assert.equal(await button('다시 시도').isDisabled(), true)
  assert.equal(calls.length, 11)

  for (const locked of await page.locator('.ser-sticker[aria-pressed="true"]').all()) await locked.click()
  await button('다시 섞기').click()
  await idea.locator('.ser-meta .ser-next').waitFor()
  assert.ok(await limit.isVisible())
  await page.goBack()
  await button('보관함 열기').click()
  await page.getByRole('dialog').getByRole('button', { name: /^선택한 아이디어 .* × / }).click()
  await idea.getByRole('heading', { name: current.title }).waitFor()
  assert.ok(await limit.isVisible())
  await page.goBack()
  assert.equal(await button('다시 시도').isDisabled(), true)
  assert.equal(calls.length, 11)

  await searchAndReplace('우산', 1)
  const serverCache = await waitForCall(11)
  reply(serverCache, 200, { ...previous, title: '서버 캐시 아이디어' })
  await idea.getByRole('heading', { name: '서버 캐시 아이디어' }).waitFor()
  assert.ok(await limit.isVisible())
  await page.goBack()
  assert.equal(await button('다시 시도').isDisabled(), true)
  await page.clock.setFixedTime(new Date(+serverTime + 1000 * monthSeconds))
  await button('다시 시도').waitFor()
  await limit.waitFor({ state: 'hidden' })
  assert.equal(await button('다시 시도').isEnabled(), true)
  assert.equal(calls.length, 12)
  console.log(`Serendipity browser regression checks passed (${mobileWebKit ? 'mobile WebKit' : 'desktop Chromium'})`)
} finally {
  resumeTrends?.()
  await browser.close()
  await app.close()
  api.closeAllConnections()
  await new Promise(resolve => api.close(resolve))
}
