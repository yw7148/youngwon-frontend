// The unconfigured proxy is real. Successful rewrites in this flow are browser fixtures.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices, webkit } from 'playwright'
import { preview } from 'vite'
import { rewritePath } from '../src/ethos/contract.mjs'

const capture = process.env.DEVHUB_ETHOS_CAPTURE_DIR
const server = await preview({
  root: fileURLToPath(new URL('..', import.meta.url)),
  preview: { host: '127.0.0.1', port: 0 },
})
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const lab = origin + '/lab/ethos'
const api = origin + rewritePath
const noteApi = /\/api\/public\/notes$/
const name = '공개 선택권'
const promptText = '공개 선택권 말고 실험실로 바꿔줘'
const storageKey = 'devhub-ethos-keywords-v1'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const savedKeywords = page => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), storageKey)

async function check(browser, label, settings) {
  const context = await browser.newContext(settings)
  const page = await context.newPage()
  const calls = []
  const errors = []
  const external = []
  await context.route(noteApi, route => route.fulfill({ json: [] }))
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (request.url() === api) calls.push(request)
    if (page.url().startsWith(lab) && !request.url().startsWith(origin + '/') && !noteApi.test(request.url())) {
      external.push(request.url())
    }
  })

  try {
    await page.goto(origin + '/#lab')
    const card = page.getByRole('link', { name: 'Ethos 베타 체험하기' })
    if (capture && !settings.isMobile) {
      await card.scrollIntoViewIfNeeded()
      await page.locator('#lab').screenshot({ path: join(capture, 'ethos-card-desktop.png'), scale: 'css' })
    }
    if (settings.isMobile) await card.tap()
    else {
      await card.focus()
      await page.keyboard.press('Enter')
    }
    await page.waitForURL(lab)
    await page.getByRole('heading', { name: 'Ethos' }).waitFor()
    const world = page.locator('.world')
    const originalTransform = await world.evaluate(el => el.style.transform)
    await button(page, '확대').click()
    assert.notEqual(await world.evaluate(el => el.style.transform), originalTransform)
    await button(page, '축소').click()
    assert.equal(await world.evaluate(el => el.style.transform), originalTransform)
    await button(page, '전체 보기').click()

    const choose = button(page, name)
    if (settings.isMobile) await choose.tap()
    else await choose.click()
    assert.equal(await choose.getAttribute('aria-pressed'), 'true')
    const prompt = page.getByRole('textbox', { name: '키워드 변경 요청' })
    const send = button(page, '변경 요청 보내기')
    await prompt.fill(promptText)
    await prompt.dispatchEvent('compositionstart', { data: '실' })
    await prompt.press('Enter')
    assert.equal(calls.length, 0)
    assert.ok(await send.isDisabled())
    await prompt.dispatchEvent('compositionend', { data: '실험실' })

    const failure = page.waitForResponse(api)
    await send.click()
    assert.equal((await failure).status(), 503)
    await page.getByRole('status').filter({ hasText: '다시 보내 주세요' }).waitFor()
    assert.equal(await prompt.inputValue(), promptText)
    assert.equal(await choose.getAttribute('aria-pressed'), 'true')
    assert.equal(await savedKeywords(page), null)

    let cancelRoute
    await page.route(api, route => new Promise(resolve => {
      cancelRoute = async () => { await route.abort().catch(() => {}); resolve() }
    }), { times: 1 })
    const dispatched = page.waitForRequest(api)
    await send.click()
    await dispatched
    await button(page, '취소').click()
    await cancelRoute()
    await page.getByRole('status').filter({ hasText: '취소했어요' }).waitFor()
    assert.equal(await prompt.inputValue(), promptText)
    assert.equal(await choose.getAttribute('aria-pressed'), 'true')
    assert.equal(await savedKeywords(page), null)

    await page.route(api, route => {
      const { prompt } = route.request().postDataJSON()
      return route.fulfill({
        headers: { 'Cache-Control': 'no-store' },
        json: { keyword: prompt === promptText ? '실험실' : '자율성', source: 'qwen' },
      })
    })
    if (settings.isMobile) {
      await prompt.focus()
      const { width, height } = settings.viewport
      await page.setViewportSize({ width, height: 430 })
      assert.ok(await prompt.evaluate(el => {
        const box = el.getBoundingClientRect()
        return document.activeElement === el && box.bottom <= visualViewport.height && box.top > 0
      }))
      await page.setViewportSize({ width, height })
    }
    await send.click()
    await page.getByRole('status').filter({ hasText: 'Ethos AI가 바꿨어요' }).waitFor()
    assert.equal(await prompt.inputValue(), '')
    assert.equal(await button(page, '실험실').getAttribute('aria-pressed'), 'true')
    assert.deepEqual(calls.map(call => call.postDataJSON()), Array.from({ length: 3 }, () => ({ keyword: name, prompt: promptText })))
    assert.ok(calls.every(call => call.method() === 'POST' && !call.headers().authorization))
    assert.equal(await page.getByText('qwen', { exact: false }).count(), 0)
    assert.deepEqual(await savedKeywords(page), { publication: { keyword: '실험실', earlier: name } })
    if (capture) await page.screenshot({ path: join(capture, 'ethos-' + label + '.png'), scale: 'css' })

    await prompt.fill('전송하지 않은 합성 문구')
    await page.reload()
    await button(page, '실험실').waitFor()
    assert.equal(await prompt.inputValue(), '')
    assert.equal(await choose.count(), 0)
    assert.equal(calls.length, 3)

    const secondTab = await context.newPage()
    await secondTab.goto(lab + '/')
    await button(secondTab, name).waitFor()
    assert.equal(await button(secondTab, name).getAttribute('aria-pressed'), 'false')
    assert.equal(await button(secondTab, '실험실').count(), 0)
    assert.equal(await savedKeywords(secondTab), null)
    await secondTab.reload()
    await secondTab.getByRole('heading', { name: 'Ethos' }).waitFor()
    await secondTab.getByRole('link', { name: 'DevHub 실험실로 돌아가기' }).click()
    await secondTab.waitForURL(origin + '/#lab')
    await secondTab.close()

    const openedTab = context.waitForEvent('page')
    await page.evaluate(href => {
      const link = document.createElement('a')
      link.href = href
      link.target = '_blank'
      link.rel = 'opener'
      document.body.append(link)
      link.click()
      link.remove()
    }, lab)
    const popup = await openedTab
    await button(popup, name).waitFor()
    assert.equal(await savedKeywords(popup), null)
    await popup.close()

    await button(page, '키워드 검색').click()
    const search = page.getByRole('combobox', { name: '키워드나 실험실 ID 검색' })
    await search.fill('ethos:lab:publication')
    await page.getByRole('option', { name: '실험실' }).waitFor()
    await search.press('ArrowDown')
    await search.press('Enter')
    assert.equal(await button(page, '실험실').getAttribute('aria-pressed'), 'true')
    await button(page, '되돌리기').click()
    assert.equal(await choose.getAttribute('aria-pressed'), 'true')
    assert.equal(await savedKeywords(page), null)
    await page.reload()
    await choose.click()
    assert.equal(await button(page, '실험실').count(), 0)
    assert.equal(await button(page, '되돌리기').isVisible(), false)
    assert.equal(await prompt.inputValue(), '')
    assert.equal(calls.length, 3)
    await prompt.fill('자율성')
    await send.click()
    await button(page, '자율성').waitFor()
    await prompt.fill('자율성')
    await send.click()
    await page.getByRole('status').filter({ hasText: '이미 사용 중인 이름이에요' }).waitFor()
    assert.equal(calls.length, 5)
    assert.deepEqual(calls.at(-1).postDataJSON(), { keyword: '자율성', prompt: '자율성' })
    assert.deepEqual(await savedKeywords(page), { publication: { keyword: '자율성', earlier: name } })
    assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), null)
    assert.deepEqual(external, [])
    assert.deepEqual(errors, [])
    await page.goBack()
    await page.waitForURL(origin + '/#lab')
    await card.waitFor()
  } finally {
    await context.close()
  }
}

try {
  if (capture) await mkdir(capture, { recursive: true })
  for (const [engine, label, settings] of [
    [chromium, 'desktop', { viewport: { width: 1440, height: 900 } }],
    [webkit, 'mobile', devices['iPhone 13']],
  ]) {
    const browser = await engine.launch()
    try { await check(browser, label, settings) }
    finally { await browser.close() }
    console.log('Ethos synthetic browser flow passed on ' + label)
  }
} finally {
  await server.close()
}
