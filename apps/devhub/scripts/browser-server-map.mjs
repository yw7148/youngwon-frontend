// CI supplies synthetic responses. Set DEVHUB_MAP_LIVE=1 to use the three read-only public routes.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices, webkit } from 'playwright'
import { preview } from 'vite'

const routePath = '/lab/server-map'
const productionWeb = 'https://devhub.youngwon.me'
const devhubEndpoint = 'https://devhub-api.youngwon.me/api/public/notes'
const live = process.env.DEVHUB_MAP_LIVE === '1'
const capture = process.env.DEVHUB_MAP_CAPTURE_DIR
const server = process.env.DEVHUB_MAP_URL ? null : await preview({
  root: fileURLToPath(new URL('..', import.meta.url)),
  preview: { host: '127.0.0.1', port: 0 },
})
const origin = process.env.DEVHUB_MAP_URL ?? 'http://127.0.0.1:' + server.httpServer.address().port
const probe = origin + '/api/server-map'
const report = { outcome: 'ok', status: 200, durationMs: 42, checkedAt: new Date().toISOString() }

async function waitForReading(page, outcome) {
  await page.locator(`[data-result="${outcome}"]`).waitFor()
  const result = page.locator('.map-result')
  assert.match(await result.innerText(), /\d+ ms/)
  assert.ok(await result.locator('time').getAttribute('datetime'))
  return result
}

async function assertInViewport(locator, label, interactive = true) {
  const inView = await locator.evaluate((element, hitTest) => {
    const box = element.getBoundingClientRect()
    const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return box.width > 0 && box.height > 0 && box.top >= 0 && box.left >= 0 &&
      box.bottom <= innerHeight && box.right <= innerWidth && (!hitTest || element.contains(center))
  }, interactive)
  assert.ok(inView, label + ' should fit the viewport without a menu covering it')
}

async function verify(browser, name, settings) {
  const context = await browser.newContext(settings)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const matchesProbe = url => url.origin + url.pathname === probe
  const experimentRequests = []
  page.on('request', request => {
    if (matchesProbe(new URL(request.url()))) experimentRequests.push(request)
  })
  if (!live) await page.route(matchesProbe, route => route.fulfill({ json: report }))
  // Isolate the journal's independent feed from this experiment.
  await page.route(devhubEndpoint, route => route.fulfill({ json: [] }))

  try {
    await page.goto(origin + '/#lab')
    const card = page.getByRole('link', { name: 'youngwon.me의 뒷면 베타 체험하기' })
    if (capture && !settings.isMobile) {
      await page.locator('#lab').screenshot({ path: join(capture, 'laboratory.png') })
    }
    if (settings.isMobile) await card.tap()
    else {
      await card.focus()
      await page.keyboard.press('Enter')
    }
    await page.waitForURL('**' + routePath)
    await page.getByRole('heading', { name: 'youngwon.me의 뒷면' }).waitFor()
    await page.reload()
    await page.getByRole('heading', { name: 'youngwon.me의 뒷면' }).waitFor()
    assert.equal(experimentRequests.length, 0, 'loading or refreshing must not start a probe')
    await page.goBack()
    await card.waitFor()
    await page.goForward()
    await page.getByRole('heading', { name: 'youngwon.me의 뒷면' }).waitFor()

    for (const name of ['DevHub 웹', 'Portfolio 웹', 'Blog 웹']) {
      const node = page.getByRole('button', { name: name + ' 역할 보기', exact: true })
      if (settings.isMobile) await node.tap()
      else {
        await node.focus()
        await page.keyboard.press('Enter')
      }
      await page.getByRole('heading', { name, exact: true }).waitFor()
      if (settings.isMobile) await page.getByRole('button', { name: '역할 설명 닫기' }).tap()
      else {
        await page.keyboard.press('Escape')
        assert.equal(await node.evaluate(element => element === document.activeElement), true)
      }
      assert.equal(await node.getAttribute('aria-expanded'), 'false')
    }

    const database = page.getByRole('button', { name: 'Oracle DB 역할 보기' })
    const storage = page.getByRole('button', { name: 'Object Storage 역할 보기' })
    const height = settings.viewport.height
    await storage.evaluate((element, viewportHeight) => {
      // Put the bottom row where the mobile dock previously overlapped it.
      window.scrollBy(0, element.getBoundingClientRect().bottom - viewportHeight + 13)
    }, height)
    await assertInViewport(database, 'Oracle DB')
    await assertInViewport(storage, 'Object Storage')
    if (capture && settings.isMobile) {
      await page.screenshot({ path: join(capture, 'map-mobile-storage.png'), scale: 'css' })
    }

    await page.getByRole('link', { name: '요청 흐름', exact: true }).click()
    await page.waitForURL('**/lab/server-map#request-flow')
    const position = await page.evaluate(() => window.scrollY)
    const packet = page.locator('.map-trace-packet')
    const movingRequest = page.locator('.map-trace-packet[data-direction="request"]:visible')
    const movingResponse = page.locator('.map-trace-packet[data-direction="response"]:visible')
    const liveResults = []
    for (const [name, action, service] of [['DevHub', '공개 메모', 'devhub'], ['Portfolio', '프로젝트 목록', 'portfolio'], ['Blog', 'RSS 피드', 'blog']]) {
      const choice = page.getByRole('radio', { name: name + ' ' + action })
      const send = page.getByRole('button', { name: '요청 보내기', exact: true })
      await assertInViewport(choice, name + ' choice')
      await choice.check()
      await assertInViewport(send, 'Send request')
      const response = page.waitForResponse(probe + '?service=' + service)
      await send.click()
      await movingRequest.waitFor()
      await assertInViewport(movingRequest, 'Outbound request packet', false)
      await assertInViewport(page.getByRole('button', { name: '일시정지' }), 'Pause')
      await assertInViewport(page.getByRole('button', { name: '응답', exact: true }), 'Response step')
      await movingResponse.waitFor()
      await assertInViewport(movingResponse, 'Returning response packet', false)
      if (capture && service === 'portfolio') {
        const file = settings.isMobile ? 'playback-mobile.png' : 'playback-laptop.png'
        await page.screenshot({ path: join(capture, file), scale: 'css' })
      }
      const network = await response
      const reading = await waitForReading(page, 'success')
      assert.equal(network.request().method(), 'GET')
      assert.equal((await network.request().allHeaders()).authorization, undefined)
      assert.equal((await network.request().allHeaders()).cookie, undefined)
      assert.match(await reading.innerText(), /HTTP 200.*DevHub 중계/s)
      liveResults.push({ service, ...await network.json() })
      await packet.waitFor({ state: 'hidden' })
      assert.equal(await page.evaluate(() => scrollY), position, name + ' playback must not scroll')
    }

    let failures = 0
    const blogProbe = probe + '?service=blog'
    await page.route(blogProbe, async route => {
      failures++
      await route.abort()
    }, { times: 1 })
    await page.getByRole('button', { name: '다시 보내기' }).click()
    await waitForReading(page, 'error')
    assert.equal(failures, 1)
    await page.getByRole('button', { name: '재시도', exact: true }).click()
    await waitForReading(page, 'success')

    const pendingRoute = Promise.withResolvers()
    await page.route(blogProbe, async route => {
      await pendingRoute.promise
      await route.fallback()
    }, { times: 1 })
    await page.getByRole('button', { name: '다시 보내기' }).click()
    const pendingButton = page.getByRole('button', { name: '측정 중' })
    assert.ok(await pendingButton.isDisabled())
    await pendingButton.evaluate(button => button.click())
    pendingRoute.resolve()
    await waitForReading(page, 'success')
    assert.equal(experimentRequests.length, 6)

    await page.getByRole('button', { name: '모의 요청', exact: true }).click()
    await page.getByRole('button', { name: '재생 속도 1배, 변경' }).click()
    await page.getByRole('button', { name: '재생 속도 2배, 변경' }).waitFor()
    await page.getByRole('button', { name: '경로 재생' }).click()
    await movingRequest.waitFor()
    await page.getByRole('button', { name: '일시정지' }).click()
    const pausedAt = await packet.getAttribute('style')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await packet.getAttribute('style'), pausedAt)
    await page.getByRole('button', { name: '계속 재생' }).click()
    await movingResponse.waitFor()
    await page.locator('.map-result').getByText('예시 응답').waitFor()
    assert.equal(experimentRequests.length, 6, 'simulation must stay in the browser')

    await page.getByLabel('모의 시나리오').selectOption('login')
    await page.getByRole('button', { name: 'Oracle DB', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'Oracle DB', exact: true }).getAttribute('aria-current'), 'step')
    await page.getByRole('button', { name: '처음으로', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: '브라우저', exact: true }).getAttribute('aria-current'), 'step')
    await page.getByLabel('모의 시나리오').selectOption('colleague')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reducedPosition = await page.evaluate(() => scrollY)
    await page.getByRole('button', { name: '경로 재생' }).click()
    await page.waitForFunction(() => document.querySelector('.map-steps [aria-current="step"]')?.getAttribute('aria-label') !== '브라우저')
    assert.equal(await page.locator('.map-packet').getAttribute('visibility'), 'hidden')
    assert.equal(await packet.isVisible(), false)
    assert.equal(await page.evaluate(() => scrollY), reducedPosition)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), settings.viewport.width)

    await page.getByRole('button', { name: '테마 전환' }).click()
    await page.locator('html.dark').waitFor({ state: 'attached' })
    await page.getByRole('link', { name: 'DevHub 실험실' }).click()
    await page.waitForURL(origin + '/#lab')
    assert.deepEqual(errors, [])
    console.log(name, JSON.stringify(liveResults))
  } finally {
    await context.close()
  }
}

async function verifyDirect(browser) {
  const context = await browser.newContext()
  try {
    // Serve the candidate assets at the approved browser origin without modifying production.
    await context.route(productionWeb + '/**', async route => {
      const local = new URL(route.request().url())
      const response = await context.request.get(origin + local.pathname + local.search)
      await route.fulfill({ response })
    })
    if (!live) await context.route(devhubEndpoint, route => route.fulfill({
      status: 200, headers: { 'Access-Control-Allow-Origin': productionWeb, 'Content-Type': 'application/json' },
    }))
    const page = await context.newPage()
    await page.goto(productionWeb + routePath)
    const response = page.waitForResponse(devhubEndpoint)
    await page.getByRole('button', { name: '요청 보내기', exact: true }).click()
    const direct = await response
    const reading = await waitForReading(page, 'success')
    assert.equal(direct.request().method(), 'HEAD')
    assert.equal((await direct.request().allHeaders()).authorization, undefined)
    assert.equal((await direct.request().allHeaders()).cookie, undefined)
    assert.match(await reading.innerText(), /브라우저 → 공개 주소/)
    console.log('Chromium direct DevHub', await reading.innerText())
  } finally {
    await context.close()
  }
}

try {
  if (capture) await mkdir(capture, { recursive: true })
  const desktop = await chromium.launch()
  try {
    await verify(desktop, 'Chromium laptop', { viewport: { width: 1280, height: 720 }, colorScheme: 'light' })
    await verifyDirect(desktop)
  } finally { await desktop.close() }
  const mobile = await webkit.launch()
  try {
    await verify(mobile, 'WebKit mobile', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, colorScheme: 'light' })
  } finally { await mobile.close() }
} finally {
  await server?.close()
}
