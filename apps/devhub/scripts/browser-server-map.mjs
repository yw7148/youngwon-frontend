// CI uses synthetic responses. DEVHUB_MAP_LIVE=1 measures the three public read-only routes.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices, webkit } from 'playwright'
import { preview } from 'vite'

const path = '/lab/server-map'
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

const button = (page, name) => page.getByRole('button', { name, exact: true })
const option = (page, name) => page.getByRole('button', { name: new RegExp('^' + name + ' (실측|모의)$') })
const disclosure = (page, service) => button(page, `${service} 요청`)
const diagram = page => page.getByRole('group', { name: '서버 구성', exact: true })
const packet = page => page.locator('.map-packet:not(.map-packet-rival)')
const step = page => page.getByRole('combobox', { name: '요청 단계' })
const geometry = page => diagram(page).locator('[data-node]').evaluateAll(elements =>
  elements.map(el => [el.dataset.node, el.getAttribute('transform'), el.querySelector('.map-device-art').getAttribute('transform')]))

async function opened(page, service) {
  const toggle = disclosure(page, service)
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
}

async function reading(page, outcome) {
  await page.locator(`[data-result="${outcome}"]`).waitFor()
  const result = page.locator('.map-result')
  assert.match(await result.innerText(), /\d+ ms/)
  assert.ok(await result.locator('time').getAttribute('datetime'))
  return result
}

async function saveViewport(page, name, settings, fullPage = false) {
  if (!capture) return
  await page.screenshot({ path: join(capture, `${name}-${settings.isMobile ? 'mobile' : 'desktop'}.png`), scale: 'css', fullPage })
}

async function activate(page, target, settings) {
  if (settings.isMobile) await target.tap()
  else {
    await target.focus()
    await page.keyboard.press('Enter')
  }
}

async function verifyMenuFits(page, settings) {
  const layout = await page.locator('.map-menu').evaluate(menu => {
    const { left, right } = menu.getBoundingClientRect()
    const buttons = [...menu.querySelectorAll('button')].filter(button => button.getClientRects().length)
    return {
      overflow: document.documentElement.scrollWidth > innerWidth || buttons.some(button => {
        const box = button.getBoundingClientRect()
        return box.left < left || box.right > right || button.scrollWidth > button.clientWidth
      }),
      smallestToggle: Math.min(...buttons.filter(button => button.hasAttribute('aria-expanded')).map(button => {
        const { width, height } = button.getBoundingClientRect()
        return Math.min(width, height)
      })),
    }
  })
  assert.equal(layout.overflow, false, 'menu labels and controls must fit')
  if (settings.isMobile) assert.ok(layout.smallestToggle >= 44, 'touch disclosure needs 44×44 CSS pixels')
}

async function verifyIdle(page) {
  assert.equal(await step(page).count(), 0)
  assert.equal(await page.locator('.map-actions, .map-result, .map-device-ping').count(), 0)
  assert.equal(await page.locator('.map-packet[visibility="visible"]').count(), 0)
}

async function verifyOverviews(page, settings, operatingGeometry) {
  const entries = [
    ['DevHub', 'devhub', '공개 메모 조회', ['devhubWeb', 'hermes', 'sqlite', 'storage'], ['devhubApi/hermes', 'devhubApi/sqlite', 'sqlite/storage']],
    ['Portfolio', 'portfolio', '프로젝트 목록', ['portfolioWeb', 'portfolioGateway', 'portfolioApi', 'oracle'], ['traefik/portfolioGateway', 'portfolioApi/oracle']],
    ['Blog', 'blog', 'RSS 피드', ['blogWeb', 'rss'], ['browser/probe', 'probe/rss']],
    ['인증', 'auth', '로그인 상태 확인', ['auth', 'oracle', 'traefik'], ['edge/traefik', 'traefik/auth', 'auth/oracle']],
    ['콘서트 예약', 'concert-reservation', '대기열 입장', ['entrantA', 'entrantB', 'concertQueue', 'seatLock', 'concertPayment', 'concertSeat'], ['entrantA/concertApp', 'concertApp/concertQueue', 'concertApp/concertPayment']],
    ['단지네', 'danjine', '입주민 인증', ['danjineApp', 'residentCheck', 'visitorRegistration', 'maintenancePayment'], ['residentCheck/visitorRegistration', 'residentCheck/maintenancePayment']],
  ]
  for (const [index, [name, id, requestName, devicesOnRoute, edgesOnRoute]] of entries.entries()) {
    const parent = button(page, name)
    const toggle = disclosure(page, name)
    const child = option(page, requestName)
    const archive = index >= 4
    await activate(page, parent, settings)
    await page.getByRole('heading', { name: `${name} 개요`, exact: true }).waitFor()
    assert.equal(await parent.getAttribute('aria-pressed'), 'true')
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    assert.equal(await child.getAttribute('aria-pressed'), 'false')
    assert.equal(await page.locator('.map-menu [aria-pressed="true"]').count(), 1)
    await verifyIdle(page)
    await verifyMenuFits(page, settings)
    if (archive) {
      await page.waitForURL('**?project=' + id)
      assert.equal(await diagram(page).locator('.map-device:not(.map-device-route), .map-wire:not(.map-wire-active)').count(), 0)
    } else {
      assert.deepEqual(await geometry(page), operatingGeometry)
      assert.ok(await diagram(page).locator('.map-device-dim').count() > 0)
      assert.equal(await page.locator('[data-node="maintenancePayment"]').count(), 0)
    }
    for (const device of devicesOnRoute) assert.equal(await diagram(page).locator(`[data-node="${device}"].map-device-route`).count(), 1)
    for (const edge of edgesOnRoute) assert.equal(await diagram(page).locator(`[data-edge="${edge}"].map-wire-active`).count(), 1)
    await saveViewport(page, `overview-${id}`, settings, true)
    const overviewGeometry = await geometry(page)
    await activate(page, child, settings)
    await step(page).waitFor()
    assert.equal(await step(page).inputValue(), '0')
    assert.equal(await parent.getAttribute('aria-pressed'), 'false')
    assert.equal(await child.getAttribute('aria-pressed'), 'true')
    assert.equal(await parent.evaluate(el => document.getElementById(el.getAttribute('aria-describedby')).textContent), `선택한 요청 · ${requestName}`)
    assert.deepEqual(await geometry(page), overviewGeometry)
    assert.equal(await page.locator('.map-device-ping').count(), 1)
    if (index === 1) await saveViewport(page, 'request-selected', settings, true)
    await activate(page, toggle, settings)
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    assert.equal(await child.isVisible(), false)
    assert.equal(await step(page).inputValue(), '0')
    assert.equal(await parent.getAttribute('aria-pressed'), 'false')
    if (index === 1) await saveViewport(page, 'request-selected-collapsed', settings, true)
    await activate(page, parent, settings)
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    assert.equal(await parent.getAttribute('aria-pressed'), 'true')
    assert.equal(await child.getAttribute('aria-pressed'), 'false')
    await activate(page, toggle, settings)
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    assert.equal(await parent.getAttribute('aria-pressed'), 'true')
    await verifyIdle(page)
    if (index === 1) await saveViewport(page, 'overview-selected-collapsed', settings, true)
    if (archive) {
      await activate(page, button(page, '전체 지도'), settings)
      await page.waitForURL('**' + path)
      assert.deepEqual(await geometry(page), operatingGeometry)
      assert.equal(await diagram(page).locator('.map-device-route, .map-device-dim, .map-wire-active, .map-wire-dim').count(), 0)
      assert.equal(await page.locator('.map-menu [aria-pressed="true"]').count(), 1)
      await verifyIdle(page)
      await page.goBack()
      await page.getByRole('heading', { name: `${name} 개요`, exact: true }).waitFor()
      await page.goForward()
      await page.waitForURL('**' + path)
      assert.equal(await button(page, '전체 지도').getAttribute('aria-pressed'), 'true')
    }
  }
  await saveViewport(page, 'overview-return-to-operating', settings, true)
}

async function revealMapAndControls(page) {
  await page.locator('.map-legend').evaluate(el => el.scrollIntoView({ block: 'start' }))
  const bounds = await page.evaluate(() => {
    const map = document.querySelector('.server-map-diagram').getBoundingClientRect()
    const controls = document.querySelector('.map-actions').getBoundingClientRect()
    const dock = document.querySelector('.site-dock').getBoundingClientRect()
    return { mapTop: map.top, controlsBottom: controls.bottom, dockBottom: dock.bottom, height: innerHeight }
  })
  assert.ok(bounds.mapTop >= 0 && bounds.controlsBottom <= bounds.height && bounds.dockBottom <= bounds.mapTop, JSON.stringify(bounds))
  return page.evaluate(() => scrollY)
}

async function playExample(page, name, outcome) {
  await option(page, name).click()
  assert.equal(await step(page).inputValue(), '0')
  await button(page, '모의 재생').click()
  await page.locator('.map-packet:not(.map-packet-rival)[data-direction="request"][visibility="visible"]').waitFor()
  await page.getByRole('status').filter({ hasText: outcome }).waitFor()
  await button(page, '처음으로').click()
  assert.equal(await step(page).inputValue(), '0')
  assert.equal(await packet(page).getAttribute('visibility'), 'hidden')
}

async function verifyRecipient(page, label, requester) {
  await page.waitForFunction(expected => {
    const control = document.querySelector('.map-current select')
    return control?.selectedOptions[0]?.text === expected
  }, label)
  assert.deepEqual(await diagram(page).locator('[data-node]:has(.map-device-ping)').evaluateAll(elements =>
    elements.map(el => el.dataset.node)), [requester])
  assert.deepEqual(await step(page).evaluate(el => ({
    last: el.selectedIndex === el.options.length - 1,
    label: el.selectedOptions[0].text,
  })), { last: true, label })
}

async function verifyFinalStep(page, { label, requester, message, outcomes }) {
  const announcement = page.locator('.map-current').getByRole('status')
  await announcement.filter({ hasText: message }).waitFor()
  assert.equal(await announcement.innerText(), message)
  await verifyRecipient(page, label, requester)
  const comparison = page.getByRole('list', { name: '예시 성공과 거절' })
  assert.equal(await comparison.getAttribute('data-complete'), 'true')
  assert.deepEqual(await comparison.getByRole('listitem').allTextContents(), outcomes)
}

async function verify(browser, name, settings) {
  const context = await browser.newContext(settings)
  const page = await context.newPage()
  const errors = []
  const calls = []
  const external = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (['xhr', 'fetch'].includes(request.resourceType())) calls.push(request.url())
    if (!request.url().startsWith(origin + '/')) external.push(request.url())
  })
  const matchesProbe = url => url.origin + url.pathname === probe
  if (!live) await page.route(matchesProbe, route => route.fulfill({ json: report }))
  await page.route(devhubEndpoint, route => route.fulfill({ json: [] }))

  try {
    await page.goto(origin + '/#lab')
    const card = page.getByRole('link', { name: 'youngwon.me의 뒷면 베타 체험하기' })
    if (settings.isMobile) await card.tap()
    else {
      await card.focus()
      await page.keyboard.press('Enter')
    }
    await page.waitForURL('**' + path)
    await diagram(page).waitFor()
    const before = await geometry(page)
    const startCalls = calls.length
    assert.equal(await button(page, '전체 지도').getAttribute('aria-pressed'), 'true')
    assert.equal(await diagram(page).locator('.map-device-dim').count(), 0)

    const navigation = page.getByRole('navigation', { name: '서버 지도 탐색' })
    const operating = navigation.getByRole('list', { name: '운영 서비스' })
    const archives = navigation.getByRole('list', { name: '과거 프로젝트' })
    assert.equal(await operating.locator(':scope > li').count(), 5)
    assert.equal(await archives.locator(':scope > li').count(), 2)
    assert.equal(await operating.locator(':scope > li').first().getByRole('button').innerText(), '전체 지도')
    assert.deepEqual(await navigation.getByRole('heading', { level: 2 }).allTextContents(), ['운영 서비스', '과거 프로젝트'])
    const devhubToggle = disclosure(page, 'DevHub')
    if (settings.isMobile) await devhubToggle.tap()
    else {
      await button(page, 'DevHub').focus()
      await page.keyboard.press('Tab')
      assert.ok(await devhubToggle.evaluate(el => el === document.activeElement))
      await page.keyboard.press('Space')
    }
    assert.equal(await devhubToggle.getAttribute('aria-expanded'), 'true')
    await option(page, '공개 메모 조회').waitFor()
    assert.equal(await button(page, '전체 지도').getAttribute('aria-pressed'), 'true')
    assert.deepEqual(await geometry(page), before)
    const accessibility = await navigation.ariaSnapshot()
    assert.match(accessibility, /heading "운영 서비스" \[level=2\]/)
    assert.match(accessibility, /heading "과거 프로젝트" \[level=2\]/)
    assert.match(accessibility, /button "전체 지도" \[pressed\]/)
    assert.match(accessibility, /button "DevHub 요청" \[expanded\]/)
    assert.match(accessibility, /button "공개 메모 조회 실측"/)
    const controlled = await devhubToggle.getAttribute('aria-controls')
    assert.equal(await page.locator('#' + controlled).isVisible(), true)

    const solid = await page.locator('.map-menu').evaluate(el => getComputedStyle(el).backgroundColor)
    assert.match(solid, /rgba?\(/)
    await saveViewport(page, 'services-light', settings)
    await button(page, '테마 전환').click()
    await page.locator('html.dark').waitFor({ state: 'attached' })
    assert.notEqual(await page.locator('.map-menu').evaluate(el => getComputedStyle(el).backgroundColor), solid)
    if (!settings.isMobile) await page.mouse.move(0, 0)
    await saveViewport(page, 'services-dark', settings)
    await button(page, '테마 전환').click()
    if (!settings.isMobile) {
      await page.mouse.move(0, 0)
      const cdp = await context.newCDPSession(page)
      await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] })
      assert.equal(await page.locator('.map-menu').evaluate(el => getComputedStyle(el).backdropFilter), 'none')
      await cdp.send('Emulation.setEmulatedMedia', { features: [] })
      await cdp.detach()
    }

    const node = button(page, 'Traefik 역할 보기')
    if (settings.isMobile) await node.tap()
    else {
      await node.focus()
      await page.keyboard.press('Enter')
    }
    await page.getByRole('heading', { name: 'Traefik', exact: true }).waitFor()
    if (settings.isMobile) await button(page, '역할 설명 닫기').tap()
    else {
      await page.keyboard.press('Escape')
      assert.ok(await node.evaluate(el => el === document.activeElement))
    }

    await verifyOverviews(page, settings, before)
    assert.equal(calls.length, startCalls, 'overview, disclosure and request selection must start zero fetches')

    const samples = []
    for (const [service, requestName, id] of [['DevHub', '공개 메모 조회', 'devhub'], ['Portfolio', '프로젝트 목록', 'portfolio'], ['Blog', 'RSS 피드', 'blog']]) {
      await opened(page, service)
      await option(page, requestName).click()
      assert.equal(calls.length, startCalls + samples.length, 'exploring must not send a probe')
      assert.deepEqual(await geometry(page), before)
      assert.ok(await diagram(page).locator('.map-device-dim').count() > 0)
      if (id === 'portfolio') {
        assert.equal(await page.locator('[data-edge="traefik/portfolioGateway"].map-wire-active').count(), 1)
        assert.equal(await page.locator('[data-node="auth"].map-device-dim').count(), 1)
      }
      const scroll = await revealMapAndControls(page)
      const response = page.waitForResponse(probe + '?service=' + id)
      await button(page, '실측 보내기').click()
      await page.locator('.map-packet:not(.map-packet-rival)[data-direction="request"][visibility="visible"]').waitFor()
      const network = await response
      const result = await reading(page, 'success')
      assert.equal(network.request().method(), 'GET')
      assert.equal((await network.request().allHeaders()).authorization, undefined)
      assert.equal((await network.request().allHeaders()).cookie, undefined)
      assert.match(await result.innerText(), /HTTP 200.*DevHub 중계/s)
      assert.equal(await page.evaluate(() => scrollY), scroll)
      samples.push({ id, ...await network.json() })
      if (id === 'portfolio') {
        await saveViewport(page, 'services-playback', settings)
        await verifyRecipient(page, '브라우저에 응답', 'browser')
        await saveViewport(page, 'live-browser-result', settings)
        await button(page, '처음으로').click()
        await step(page).selectOption({ label: '브라우저에 응답' })
        await verifyRecipient(page, '브라우저에 응답', 'browser')
      }
    }

    let failed = 0
    const blogProbe = probe + '?service=blog'
    await page.route(blogProbe, route => { failed++; return route.abort() }, { times: 1 })
    await button(page, '다시 보내기').click()
    await reading(page, 'error')
    assert.equal(failed, 1)
    await button(page, '재시도').click()
    await reading(page, 'success')

    const pendingRoute = Promise.withResolvers()
    await page.route(blogProbe, async route => {
      await pendingRoute.promise
      await route.fulfill({ json: { ...report, durationMs: 8199 } })
    }, { times: 1 })
    // Let the next fetch settle after cancellation to exercise stale-result handling.
    await page.evaluate(() => {
      const fetch = window.fetch
      window.fetch = (input, init) => {
        window.fetch = fetch
        init.signal.addEventListener('abort', () => { document.documentElement.dataset.probeAborted = 'true' })
        return fetch(input, { ...init, signal: undefined })
      }
    })
    const heldRequest = page.waitForRequest(blogProbe)
    const lateResponse = page.waitForResponse(blogProbe)
    await button(page, '다시 보내기').click()
    await heldRequest
    const pending = button(page, '측정 중')
    assert.ok(await pending.isDisabled())
    const callsDuring = calls.length
    await pending.evaluate(el => el.click())
    await page.locator('.map-packet[visibility="visible"]').waitFor()
    await activate(page, disclosure(page, 'Blog'), settings)
    assert.ok(await button(page, '일시정지').isVisible(), 'closing a disclosure must preserve running playback')
    assert.equal(await pending.getAttribute('aria-disabled'), 'true')
    await activate(page, button(page, 'Blog'), settings)
    await page.getByRole('heading', { name: 'Blog 개요', exact: true }).waitFor()
    await verifyIdle(page)
    assert.equal(await page.locator('html').getAttribute('data-probe-aborted'), 'true')
    pendingRoute.resolve()
    assert.equal((await (await lateResponse).json()).durationMs, 8199)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await verifyIdle(page)
    assert.equal(calls.length, callsDuring)
    await saveViewport(page, 'late-response-overview', settings, true)
    await opened(page, '인증')
    await option(page, '로그인 상태 확인').click()
    assert.equal(await page.locator('[data-edge="traefik/auth"].map-wire-active').count(), 1)
    assert.equal(await page.locator('[data-node="portfolioGateway"].map-device-dim').count(), 1)

    await button(page, '재생 속도 1배, 변경').click()
    await button(page, '모의 재생').click()
    await page.locator('.map-packet[visibility="visible"]').waitFor()
    await button(page, '일시정지').click()
    const paused = await packet(page).getAttribute('transform')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await packet(page).getAttribute('transform'), paused)
    await button(page, '계속 재생').click()
    await page.getByRole('status').filter({ hasText: 'HTTP 200' }).waitFor()
    await step(page).selectOption({ label: 'Traefik' })
    assert.match(await page.locator('.map-current').innerText(), /Auth Server/)
    await opened(page, 'DevHub')
    await playExample(page, '비로그인 작업실 접근', 'HTTP 401')
    await playExample(page, 'AI 동료에게 질문', 'HTTP 200')
    assert.equal(calls.length, callsDuring, 'the current simulations must remain local')

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await button(page, '모의 재생').click()
    await page.waitForFunction(() => Number(document.querySelector('.map-current select')?.value) > 0)
    assert.equal(await packet(page).getAttribute('visibility'), 'hidden')
    await activate(page, button(page, 'DevHub'), settings)
    await page.getByRole('heading', { name: 'DevHub 개요', exact: true }).waitFor()
    await verifyIdle(page)
    await page.emulateMedia({ reducedMotion: 'no-preference' })

    const externalBeforeArchives = external.length
    await page.goto(origin + path + '?project=concert-reservation')
    await page.getByRole('heading', { name: '대기열 입장', exact: true }).waitFor()
    const concertGeometry = await geometry(page)
    assert.equal(await disclosure(page, '콘서트 예약').getAttribute('aria-expanded'), 'true')
    assert.equal(await option(page, '대기열 입장').getAttribute('aria-pressed'), 'true')
    await saveViewport(page, 'direct-concert', settings, true)
    await page.reload()
    await page.getByRole('heading', { name: '대기열 입장', exact: true }).waitFor()
    assert.equal(await step(page).inputValue(), '0')
    await button(page, '재생 속도 1배, 변경').click()
    await playExample(page, '대기열 입장', '활성 상태가 된')

    const browserResponse = {
      label: '브라우저에 응답', requester: 'browser',
      message: 'A-07이 임시 선점됩니다. 예약을 확정하려면 결제가 필요합니다.',
      outcomes: ['임시 선점 · 결제 전 좌석 확보', '선점 거절 · 이미 사용 중인 좌석'],
    }
    await option(page, '좌석 임시 선점').click()
    await revealMapAndControls(page)
    await button(page, '모의 재생').click()
    await verifyFinalStep(page, browserResponse)
    await saveViewport(page, 'concert-browser-result', settings)
    await button(page, '처음으로').click()
    await step(page).selectOption({ label: browserResponse.label })
    await verifyFinalStep(page, browserResponse)
    await saveViewport(page, 'concert-browser-selected', settings)

    const conflictResponse = {
      label: '예매자 A에게 응답', requester: 'entrantA',
      message: '예매자 A가 A-07을 임시 선점했고, 예매자 B는 거절됐습니다.',
      outcomes: ['예매자 A · A-07 임시 선점', '예매자 B · 잠금 획득 실패로 거절'],
    }

    await option(page, '같은 좌석 동시 시도').click()
    assert.deepEqual(await geometry(page), concertGeometry)
    assert.equal(await page.locator('[data-node="entrantB"].map-device-route').count(), 1)
    const collisions = page.locator('.map-comparison')
    assert.match(await collisions.innerText(), /예매자 A.*A-07.*예매자 B.*거절/s)
    await revealMapAndControls(page)
    await button(page, '모의 재생').click()
    await page.locator('.map-packet-rival[visibility="visible"]').waitFor()
    await saveViewport(page, 'concert', settings)
    await verifyFinalStep(page, conflictResponse)
    await saveViewport(page, 'concert-result', settings)
    await button(page, '처음으로').click()
    assert.equal(await page.locator('.map-packet-rival').getAttribute('visibility'), 'hidden')
    await step(page).selectOption({ label: conflictResponse.label })
    await verifyFinalStep(page, conflictResponse)
    await saveViewport(page, 'concert-selected', settings)
    await playExample(page, '결제로 예약 확정', '결제와 예약 확정이 완료')

    await opened(page, '단지네')
    await option(page, '방문 차량 등록').click()
    await page.waitForURL('**?project=danjine')
    assert.equal(await option(page, '방문 차량 등록').getAttribute('aria-pressed'), 'true')
    await page.goBack()
    await page.waitForURL('**?project=concert-reservation')
    await page.getByRole('heading', { name: '대기열 입장', exact: true }).waitFor()
    await page.goForward()
    await page.waitForURL('**?project=danjine')
    await page.getByRole('heading', { name: '입주민 인증', exact: true }).waitFor()

    await page.goto(origin + path + '?project=danjine')
    await page.getByRole('heading', { name: '입주민 인증', exact: true }).waitFor()
    assert.equal(await option(page, '입주민 인증').getAttribute('aria-pressed'), 'true')
    assert.equal(await disclosure(page, '단지네').getAttribute('aria-expanded'), 'true')
    await saveViewport(page, 'direct-danjine', settings, true)
    const danjineGeometry = await geometry(page)
    await button(page, '재생 속도 1배, 변경').click()
    await playExample(page, '입주민 인증', '전용 기능이 열립니다')
    await playExample(page, '방문 차량 등록', '방문 차량 등록 완료')
    await option(page, '관리비 납부').click()
    assert.deepEqual(await geometry(page), danjineGeometry)
    await revealMapAndControls(page)
    await button(page, '모의 재생').click()
    await page.locator('.map-packet[visibility="visible"]').waitFor()
    await saveViewport(page, 'danjine', settings)
    await page.getByRole('status').filter({ hasText: '납부 완료가 표시됩니다' }).waitFor()
    await verifyRecipient(page, '브라우저에 응답', 'browser')
    await button(page, '모의 재생').click()
    await page.locator('.map-packet[visibility="visible"]').waitFor()
    await activate(page, button(page, '단지네'), settings)
    await page.getByRole('heading', { name: '단지네 개요', exact: true }).waitFor()
    await verifyIdle(page)
    assert.deepEqual(await geometry(page), danjineGeometry)
    await saveViewport(page, 'archive-playback-cancelled', settings, true)
    await button(page, '전체 지도').click()
    await page.waitForURL('**' + path)
    assert.deepEqual(await geometry(page), before)
    await page.goto(origin + path + '?project=unknown')
    await page.waitForURL('**' + path)
    assert.equal(await button(page, '전체 지도').getAttribute('aria-pressed'), 'true')
    assert.equal(calls.length, callsDuring, 'historic scenarios must not send any API request')
    assert.equal(external.length, externalBeforeArchives, 'historic scenarios must not load external assets')
    assert.deepEqual(errors, [])
    console.log(name, 'passed: six overviews, disclosure, history, stale response, final recipients and zero overview/simulation fetches', JSON.stringify(samples))
  } finally {
    await context.close()
  }
}

async function verifyDirect(browser, name, settings) {
  const context = await browser.newContext(settings)
  try {
    // Serve the candidate at the approved browser origin without changing production.
    await context.route(productionWeb + '/**', async route => {
      const local = new URL(route.request().url())
      await route.fulfill({ response: await context.request.get(origin + local.pathname + local.search) })
    })
    if (!live) await context.route(devhubEndpoint, route => route.fulfill({
      status: 200, headers: { 'Access-Control-Allow-Origin': productionWeb, 'Content-Type': 'application/json' },
    }))
    const page = await context.newPage()
    await page.goto(productionWeb + path)
    await opened(page, 'DevHub')
    await option(page, '공개 메모 조회').click()
    const response = page.waitForResponse(devhubEndpoint)
    await button(page, '실측 보내기').click()
    const direct = await response
    const result = await reading(page, 'success')
    assert.equal(direct.request().method(), 'HEAD')
    assert.equal((await direct.request().allHeaders()).authorization, undefined)
    assert.equal((await direct.request().allHeaders()).cookie, undefined)
    assert.match(await result.innerText(), /브라우저 → 공개 주소/)
    console.log(name, 'direct DevHub', await result.innerText())
  } finally {
    await context.close()
  }
}

try {
  if (capture) await mkdir(capture, { recursive: true })
  const [desktop, mobile] = await Promise.all([chromium.launch(), webkit.launch()])
  try {
    const laptop = { viewport: { width: 1280, height: 720 }, colorScheme: 'light' }
    const phone = { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, colorScheme: 'light' }
    await Promise.all([
      verify(desktop, 'Chromium laptop', laptop),
      verify(mobile, 'WebKit mobile', phone),
      verifyDirect(desktop, 'Chromium laptop', laptop),
      verifyDirect(mobile, 'WebKit mobile', phone),
    ])
  } finally {
    await Promise.all([desktop.close(), mobile.close()])
  }
} finally {
  await server?.close()
}
