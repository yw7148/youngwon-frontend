import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices } from 'playwright'
import { preview } from 'vite'

const capture = process.env.DEVHUB_MAP_CAPTURE_DIR
const local = process.env.DEVHUB_MAP_URL ? null : await preview({
  root: fileURLToPath(new URL('..', import.meta.url)), preview: { host: '127.0.0.1', port: 0 },
})
const origin = process.env.DEVHUB_MAP_URL ?? 'http://127.0.0.1:' + local.httpServer.address().port
const pageUrl = origin + '/lab/server-map'
const button = (context, name) => context.getByRole('button', { name, exact: true })
const element = (context, name) => context.getByLabel(name, { exact: true })
const launch = page => button(page, 'Recast')
const dialog = page => page.getByRole('dialog', { name: 'Recast', exact: true })
const tooltip = page => page.getByRole('tooltip', { includeHidden: true })
const tooltipText = '이 설계를 내 환경에 맞게 가져가기'

async function verifyDescription(page) {
  const trigger = launch(page)
  await trigger.waitFor()
  assert.equal(await trigger.locator('svg').getAttribute('aria-hidden'), 'true')
  assert.equal(await trigger.getAttribute('aria-describedby'), await tooltip(page).getAttribute('id'))
  const session = await page.context().newCDPSession(page)
  try {
    const { root } = await session.send('DOM.getDocument')
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.starter-trigger' })
    const { nodes: [node] } = await session.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
    assert.equal(node.name.value, 'Recast')
    assert.equal(node.description.value, tooltipText)
  } finally {
    await session.detach()
  }
}

async function verifyTooltip(page) {
  const trigger = launch(page)
  const hint = tooltip(page)
  const breadcrumb = page.getByRole('link', { name: 'DevHub 실험실', exact: true })
  const contractTrigger = button(page, 'API 계약 체험')
  await verifyDescription(page)
  assert.equal(await hint.isVisible(), false)
  await trigger.hover()
  await hint.waitFor()
  assert.equal(await hint.innerText(), tooltipText)
  assert.ok(await hint.evaluate(el => {
    const { left, right, top, bottom } = el.getBoundingClientRect()
    return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight &&
      el === document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
  }), 'tooltip must fit and render above the map')
  if (capture) await page.screenshot({ path: join(capture, 'recast-desktop-tooltip.png') })
  await hint.hover()
  assert.equal(await hint.isVisible(), true)
  await page.keyboard.press('Escape')
  await hint.waitFor({ state: 'hidden' })
  await breadcrumb.hover()
  await trigger.hover()
  await hint.waitFor()
  await breadcrumb.hover()
  await hint.waitFor({ state: 'hidden' })

  await breadcrumb.focus()
  await page.keyboard.press('Tab')
  assert.equal(await contractTrigger.evaluate(el => el === document.activeElement), true)
  await page.keyboard.press('Tab')
  await hint.waitFor()
  assert.equal(await trigger.evaluate(el => el === document.activeElement), true)
  await page.keyboard.press('Shift+Tab')
  await hint.waitFor({ state: 'hidden' })
  await page.keyboard.press('Tab')
  await hint.waitFor()
  await page.keyboard.press('Escape')
  await hint.waitFor({ state: 'hidden' })
  assert.equal(await trigger.evaluate(el => el === document.activeElement), true)
}

async function verifyPanel(page) {
  const panel = dialog(page)
  assert.equal(await panel.getByRole('heading', { name: 'Recast', exact: true }).isVisible(), true)
  assert.equal(await panel.getByText('영원의 설계를, 당신의 환경으로.', { exact: true }).isVisible(), true)
  assert.equal(await panel.getByText('환경을 고르고 프롬프트를 복사하세요.', { exact: true }).isVisible(), true)
  assert.deepEqual(await panel.locator('section h3, details summary').allTextContents(),
    ['범위와 실행 환경', '프롬프트', '공개 MCP 연결', 'Markdown 가져가기'])
  assert.equal(await tooltip(page).isVisible(), false)
  assert.ok(await panel.evaluate(el => {
    const { left, right, top, bottom } = el.getBoundingClientRect()
    return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight &&
      el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth
  }), 'panel must fit the viewport and scroll without horizontal clipping')
}

async function scope(page, expected) {
  await dialog(page).waitFor()
  assert.equal(await element(dialog(page), '범위').inputValue(), expected)
}

async function close(page, keyboard = false) {
  if (keyboard) await page.keyboard.press('Escape')
  else await button(dialog(page), 'Recast 닫기').click()
  await dialog(page).waitFor({ state: 'hidden' })
  assert.equal(await launch(page).evaluate(el => document.activeElement === el), true)
}

async function copy(page, field, buttonName) {
  const expected = await element(dialog(page), field).inputValue()
  await button(dialog(page), buttonName).click()
  await dialog(page).getByRole('status').filter({ hasText: '복사 완료' }).waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected)
  return expected
}

async function exportGuide(page, variant, selections) {
  const panel = dialog(page)
  for (const [key, value] of Object.entries(selections)) await element(panel, key).selectOption(value)
  const prompt = await copy(page, '프롬프트 미리보기', '프롬프트 복사')
  await panel.locator('.starter-markdown summary').click()
  const markdown = await copy(page, 'Markdown 미리보기', 'Markdown 복사')
  const downloadPromise = page.waitForEvent('download')
  await button(panel, 'Markdown 다운로드').click()
  const downloaded = await downloadPromise
  assert.equal(downloaded.suggestedFilename(), 'server-map-request-devhub.md')
  assert.equal(await readFile(await downloaded.path(), 'utf8'), markdown)
  if (capture) {
    await writeFile(join(capture, variant + '-copied-prompt.txt'), prompt)
    await writeFile(join(capture, variant + '-copied-guide.md'), markdown)
    await page.screenshot({ path: join(capture, variant + '-desktop.png') })
  }
  await panel.locator('.starter-markdown summary').click()
  return { prompt, markdown }
}

async function verifyDesktop(browser) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 950 }, permissions: ['clipboard-read', 'clipboard-write'] })
  try {
    const page = await context.newPage()
    const requests = []
    const errors = []
    page.on('request', request => { if (['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url()) })
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(pageUrl)
    await verifyTooltip(page)
    await page.keyboard.press('Enter')
    await scope(page, 'operations')
    await verifyPanel(page)
    if (capture) await page.screenshot({ path: join(capture, 'recast-desktop-panel.png') })
    const panel = dialog(page)
    assert.equal(await panel.locator('select').count(), 4)
    assert.equal(await panel.locator('select').first().locator('option').count(), 20)
    await panel.locator('.starter-connect summary').click()
    assert.equal(await copy(page, 'MCP 주소', '주소 복사'), origin + '/api/server-map-mcp')
    assert.equal(await copy(page, 'Claude Code 연결 예', '연결 예 복사'),
      'claude mcp add --transport http devhub-server-map ' + origin + '/api/server-map-mcp')
    await close(page, true)

    const services = [
      ['DevHub', 'devhub'], ['Portfolio', 'portfolio'], ['Blog', 'blog'], ['인증', 'auth'],
      ['콘서트 예약', 'concert-reservation'], ['단지네', 'danjine'],
    ]
    for (const [name, id] of services) {
      await button(page, name).click()
      await launch(page).click()
      await scope(page, 'service:' + id)
      await element(panel, '범위').selectOption('request:devhub')
      await close(page)
      assert.equal(await button(page, name).getAttribute('aria-pressed'), 'true')
    }

    await button(page, 'DevHub').click()
    const toggle = button(page, 'DevHub 요청')
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    const request = button(page, '공개 메모 조회 실측')
    await request.click()
    await page.locator('.map-trace[data-stage="1"]').waitFor()
    await launch(page).click()
    await scope(page, 'request:devhub')
    const stage = page.locator('select[aria-label="요청 단계"]')
    const pausedAt = await stage.inputValue()
    const aws = await exportGuide(page, 'aws-kubernetes-spring', { '클라우드·호스트': 'aws', '실행 방식': 'kubernetes', '백엔드': 'spring' })
    const local = await exportGuide(page, 'local-compose-node', { '클라우드·호스트': 'local', '실행 방식': 'compose', '백엔드': 'node' })
    assert.equal(aws.markdown.split('## 선택한 환경')[0], local.markdown.split('## 선택한 환경')[0])
    const calls = text => text.split('\n').filter(line => line.startsWith('- get_'))
    assert.deepEqual(calls(aws.prompt), calls(local.prompt))
    assert.match(aws.prompt, /AWS[\s\S]*Kubernetes[\s\S]*Spring Boot[\s\S]*Ingress/)
    assert.match(local.prompt, /Docker Compose[\s\S]*Node\.js[\s\S]*루프백/)
    await element(panel, '백엔드').selectOption('custom')
    const custom = element(panel, '백엔드 이름')
    await custom.fill('https://example.test')
    assert.equal(await custom.getAttribute('aria-invalid'), 'true')
    assert.equal(await button(panel, '프롬프트 복사').isDisabled(), true)
    await custom.fill('ASP.NET Core')
    assert.match(await element(panel, '프롬프트 미리보기').inputValue(), /"backend": "ASP\.NET Core"/)
    await close(page, true)
    assert.equal(await request.getAttribute('aria-pressed'), 'true')
    assert.equal(await stage.inputValue(), pausedAt)
    assert.ok(await button(page, '자동 재생').isVisible())
    assert.equal(await button(page, '실측 보내기').isEnabled(), true)
    assert.deepEqual(requests, [])

    let releaseProbe
    const pausedProbe = new Promise(resolve => { releaseProbe = resolve })
    const direct = origin === 'https://devhub.youngwon.me'
    const endpoint = direct ? 'https://devhub-api.youngwon.me/api/public/notes' : origin + '/api/server-map?service=devhub'
    await page.route(endpoint, async route => {
      assert.equal(route.request().method(), direct ? 'HEAD' : 'GET')
      await pausedProbe
      if (direct) return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': origin, 'Content-Type': 'application/json' } })
      await route.fulfill({ json: { outcome: 'ok', status: 200, durationMs: 20, checkedAt: '2026-12-14T00:00:00Z' } })
    })
    await button(page, '실측 보내기').click()
    await button(page, '측정 중').waitFor()
    await launch(page).click()
    await scope(page, 'request:devhub')
    await element(panel, '범위').selectOption('service:danjine')
    releaseProbe()
    await close(page)
    await page.locator('[data-result="success"]').waitFor()
    assert.equal(await request.getAttribute('aria-pressed'), 'true')
    assert.deepEqual(requests, [endpoint])
    assert.deepEqual(errors, [])
    console.log('Chromium desktop: Recast hover, keyboard, Escape and accessible description, selection defaults, real clipboard (four outputs), download and zero fetch/XHR')
  } finally {
    await context.close()
  }
}

async function captureSettledTouch(page, filename) {
  if (!capture) return
  // Browsers can still paint a tap highlight for a few frames after the tap resolves.
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(capture, filename) })
}

async function verifyMobile(browser) {
  const context = await browser.newContext({
    ...devices['iPhone SE'], browserName: 'chromium', viewport: { width: 320, height: 568 }, colorScheme: 'dark',
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  try {
    const page = await context.newPage()
    await page.goto(pageUrl + '?project=danjine')
    if (!await page.locator('html.dark').count()) {
      const more = page.locator('.dock-more > summary')
      await more.tap()
      await button(page, '테마 전환').tap()
      await more.tap()
    }
    await page.locator('html.dark').waitFor({ state: 'attached' })
    await verifyDescription(page)
    assert.equal(await tooltip(page).isVisible(), false)
    await launch(page).tap()
    await scope(page, 'request:residentCheck')
    await verifyPanel(page)
    const panel = dialog(page)
    await page.evaluate(() => document.fonts.ready)
    const singleLine = await panel.locator('.starter-delivery summary').evaluateAll(summaries => summaries.map(summary => {
      const range = document.createRange()
      range.selectNodeContents(summary)
      // Latin and Korean fonts may produce separate rectangles on the same line.
      const boxes = Array.from(range.getClientRects())
      return boxes.length > 0 && summary.scrollWidth <= summary.clientWidth &&
        Math.max(...boxes.map(box => box.top)) < Math.min(...boxes.map(box => box.bottom))
    }))
    assert.deepEqual(singleLine, [true, true], 'Each delivery label fits on one line at 320px')
    assert.equal(await panel.evaluate(el => getComputedStyle(el).colorScheme), 'dark')
    assert.equal(await launch(page).evaluate(el => getComputedStyle(el).webkitTapHighlightColor), 'rgba(0, 0, 0, 0)')
    await captureSettledTouch(page, 'recast-mobile-first-tap.png')
    await panel.locator('.starter-markdown summary').tap()
    const markdown = await copy(page, 'Markdown 미리보기', 'Markdown 복사')
    assert.match(markdown, /request:residentCheck/)
    const download = page.waitForEvent('download')
    await button(panel, 'Markdown 다운로드').tap()
    assert.equal(await readFile(await (await download).path(), 'utf8'), markdown)
    await panel.locator('.starter-markdown summary').tap()
    assert.match(await copy(page, '프롬프트 미리보기', '프롬프트 복사'), /"requestId":"residentCheck"/)
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('unavailable fixture')) } })
    })
    await button(panel, '프롬프트 복사').tap()
    await panel.getByRole('status').filter({ hasText: '직접 복사' }).waitFor()
    const offered = await element(panel, '프롬프트 미리보기').evaluate(el => ({
      focused: el === document.activeElement, start: el.selectionStart, end: el.selectionEnd, length: el.value.length,
    }))
    assert.deepEqual(offered, { focused: true, start: 0, end: offered.length, length: offered.length })
    await captureSettledTouch(page, 'starter-mobile-copy-fallback.png')
    await close(page)
    assert.equal(await button(page, '입주민 인증 모의').getAttribute('aria-pressed'), 'true')
    assert.equal(new URL(page.url()).searchParams.get('project'), 'danjine')
    await button(page, '콘서트 예약').tap()
    await launch(page).tap()
    await scope(page, 'service:concert-reservation')
    await close(page)
    await page.goBack()
    assert.equal(await button(page, '입주민 인증 모의').getAttribute('aria-pressed'), 'true')
    console.log('Chromium 320px touch: first tap opens Recast with visible guidance, preserved project request, dark theme, real clipboard, Markdown download, selectable fallback and history')
  } finally {
    await context.close()
  }
}

async function verifyContract(browser, mobile) {
  const context = await browser.newContext(mobile ? {
    ...devices['iPhone SE'], browserName: 'chromium', viewport: { width: 320, height: 568 }, colorScheme: 'dark',
  } : { viewport: { width: 1366, height: 950 }, colorScheme: 'light' })
  try {
    const page = await context.newPage()
    const requests = []
    const errors = []
    await page.route('**/*', route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === origin && !url.pathname.startsWith('/api/') && !['fetch', 'xhr'].includes(request.resourceType())) {
        return route.continue()
      }
      requests.push(request.url())
      return route.abort()
    })
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(pageUrl)
    const trigger = button(page, 'API 계약 체험')
    const panel = page.getByRole('dialog', { name: 'DevHub API 계약 체험' })
    const activate = async control => {
      if (mobile) await control.tap()
      else {
        await control.focus()
        await page.keyboard.press('Enter')
      }
    }
    if (mobile && !await page.locator('html.dark').count()) {
      const more = page.locator('.dock-more > summary')
      await more.tap()
      await button(page, '테마 전환').tap()
      await more.tap()
    }
    if (mobile) await page.locator('html.dark').waitFor({ state: 'attached' })
    await activate(button(page, 'DevHub'))
    assert.equal(await button(page, 'DevHub').getAttribute('aria-pressed'), 'true')
    await activate(trigger)
    await panel.waitFor()
    assert.equal(await panel.evaluate(el => getComputedStyle(el).colorScheme), mobile ? 'dark' : 'light')
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth))
    const result = panel.getByRole('status')
    const consumer = panel.getByRole('region', { name: '기존 소비자의 타입' }).locator('pre')
    const diff = panel.getByRole('region', { name: '생성된 타입 차이' }).locator('pre')
    const example = panel.getByRole('region', { name: '예시 JSON 응답' }).locator('pre')
    const readExample = async () => JSON.parse(await example.textContent())
    const original = await readExample()
    const originalType = await consumer.textContent()
    const originalDiff = await diff.textContent()
    assert.match(await panel.textContent(), /합성 데이터.*GET \/api\/public\/notes/s)
    assert.match(originalType, /title: string/)
    assert.equal(original[0].title, '예시 메모')
    assert.equal(Object.hasOwn(original[0], 'link'), false)
    assert.match(await result.textContent(), /호환 가능/)

    await activate(button(panel, '필수 title 제거'))
    assert.match(await result.textContent(), /호환성 깨짐.*필수 필드 title/s)
    assert.match(await diff.textContent(), /^-\s+title: string$/m)
    const removed = { ...original[0] }
    delete removed.title
    assert.deepEqual(await readExample(), [removed])
    assert.equal(await consumer.textContent(), originalType)
    if (capture && !mobile) await page.screenshot({ path: join(capture, 'contract-required-title-removed.png') })

    await activate(button(panel, '선택 link 추가'))
    assert.match(await result.textContent(), /호환 가능.*모르는 필드 link/s)
    assert.match(await diff.textContent(), /^\+\s+link\?: string \| null$/m)
    assert.doesNotMatch(await diff.textContent(), /^-/m)
    assert.deepEqual(await readExample(), [{ ...original[0], link: 'https://example.test' }])
    assert.equal(await consumer.textContent(), originalType)
    if (capture && !mobile) await page.screenshot({ path: join(capture, 'contract-optional-link-added.png') })

    await activate(button(panel, '초기화'))
    assert.match(await result.textContent(), /호환 가능.*필수 필드/s)
    assert.deepEqual(await readExample(), original)
    assert.equal(await diff.textContent(), originalDiff)
    if (mobile) await button(panel, 'API 계약 체험 닫기').tap()
    else await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    assert.equal(await trigger.evaluate(el => el === document.activeElement), true)
    assert.equal(await button(page, 'DevHub').getAttribute('aria-pressed'), 'true')
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
    console.log(`Contract exercise: ${mobile ? '320px dark touch' : 'desktop light keyboard'}, baseline, both diffs, reset, focus, zero API or external requests`)
  } finally {
    await context.close()
  }
}

let browser
try {
  if (capture) await mkdir(capture, { recursive: true })
  browser = await chromium.launch()
  if (process.env.DEVHUB_MAP_CONTRACT_ONLY !== '1') {
    await verifyDesktop(browser)
    await verifyMobile(browser)
  }
  await verifyContract(browser, false)
  await verifyContract(browser, true)
} finally {
  await browser?.close()
  if (local) await new Promise(resolve => local.httpServer.close(resolve))
}
