import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const app = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await app.listen()
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
  const calls = []
  await page.route('**/api/serendipity-trends', route => route.fulfill({ json: {
    sources: [
      { id: 'github', status: 'unavailable' },
      { id: 'geeknews', status: 'fresh', updatedAt: new Date().toISOString(), entries: [
        { keyword: '셀 편집', title: '셀 편집 도구', url: 'https://news.hada.io/topic?id=1' },
        { keyword: '허용하지_않는_단어', title: '잘못된 키워드', url: 'https://news.hada.io/topic?id=2' },
      ] },
    ],
  } }))
  await page.route('**/api/devhub/lab/serendipity/ideas', route => {
    assert.equal(route.request().method(), 'POST')
    assert.equal(route.request().headers().authorization, undefined)
    calls.push({ route, keywords: route.request().postDataJSON().keywords })
    // Hold each response until the UI reaches the state under test.
  })

  async function waitForCall(index) {
    for (let attempt = 0; attempt < 200 && !calls[index]; attempt++) await new Promise(resolve => setTimeout(resolve, 20))
    assert.ok(calls[index], 'Missing idea request #' + (index + 1))
    return calls[index]
  }

  function button(name) {
    return page.getByRole('button', { name, exact: true })
  }

  const idea = page.getByRole('region', { name: '생성된 아이디어' })
  const origin = app.resolvedUrls.local[0]
  await page.goto(new URL('/lab/serendipity', origin).href)
  const first = await waitForCall(0)
  assert.deepEqual(first.keywords, ['부동산', '철새', '셀 편집'])
  await page.getByRole('button', { name: /트렌드.*공개 작업/ }).click()
  await page.getByText('현재 목록을 불러올 수 없어요.').waitFor()
  assert.equal(await button('허용하지_않는_단어').count(), 0)
  await button('닫기').click()

  await button('부동산 고정').click()
  await button('다시 섞기').click()
  await button('다시 섞기').click()
  const visibleLabels = await page.locator('.ser-sticker > span').allTextContents()
  const cloudLabels = await page.locator('.ser-word > span').allTextContents()
  assert.equal(new Set(cloudLabels.map(label => label.toLowerCase())).size, cloudLabels.length)
  assert.equal(visibleLabels[0], '부동산')
  assert.equal(new Set(visibleLabels).size, 3)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  // The slow result is still useful for undo but may never replace the current idea.
  await first.route.fulfill({ json: { title: '이전 아이디어', description: '부동산, 철새, 셀 편집으로 만든 첫 장면이에요.', model: 'fixture' } })
  const second = await waitForCall(1)
  assert.deepEqual(second.keywords, visibleLabels)
  assert.notEqual(await idea.getByRole('heading').textContent(), '이전 아이디어')
  await second.route.fulfill({ status: 429, headers: { 'Retry-After': '2', 'Access-Control-Expose-Headers': 'Retry-After' } })
  await idea.getByText('요청이 몰렸어요. 2초 후 다시 시도해 주세요.').waitFor()
  assert.equal(await button('다시 시도').isDisabled(), true)
  assert.equal(calls.length, 2)
  await button('다시 시도').click()
  const retry = await waitForCall(2)
  assert.deepEqual(retry.keywords, visibleLabels)
  await retry.route.fulfill({ json: { title: '선택한 아이디어', description: '바뀐 단어를 현재 장면에 적용했어요.', model: 'fixture' } })
  await idea.getByRole('heading', { name: '선택한 아이디어' }).waitFor()
  await button('아이디어 보관').click()
  await button('이전 조합').click()
  await button('이전 조합').click()
  await idea.getByRole('heading', { name: '이전 아이디어' }).waitFor()
  await button('보관함 열기').click()
  await page.getByRole('dialog').getByRole('button', { name: /^선택한 아이디어/ }).first().click()
  await idea.getByRole('heading', { name: '선택한 아이디어' }).waitFor()
  assert.equal(calls.length, 3)
  await button('다시 섞기').click()
  const rejected = await waitForCall(3)
  await rejected.route.fulfill({ status: 400 })
  await idea.getByText('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.').waitFor()
  assert.equal(await button('다시 시도').count(), 0)
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.equal(calls.length, 4)
  console.log('Serendipity browser regression checks passed')
} finally {
  await browser.close()
  await app.close()
}
