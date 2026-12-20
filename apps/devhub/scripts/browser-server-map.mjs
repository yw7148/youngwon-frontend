// CI uses synthetic responses. DEVHUB_MAP_LIVE=1 measures the three public read-only routes.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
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
const details = page => page.getByRole('dialog').filter({ has: page.getByRole('button', { name: '역할 설명 닫기' }) })
const packet = page => page.locator('.map-packet:not(.map-packet-rival)')
const step = page => page.locator('select[aria-label="요청 단계"]')
const stepCopy = page => page.locator('.map-current').evaluate(el => ({
  title: el.querySelector('strong').innerText.replace(/\s+/g, ' ').trim(),
  sentence: el.querySelector('p').innerText.trim(),
}))
const geometry = page => diagram(page).locator('[data-node]').evaluateAll(elements =>
  elements.map(el => [el.dataset.node, el.getAttribute('transform'), el.querySelector('.map-device-art').getAttribute('transform')]))

async function opened(page, service) {
  const toggle = disclosure(page, service)
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
}

async function withPlaybackOptions(page, action) {
  const options = page.locator('.map-step-options')
  const summary = options.locator('summary')
  const wasOpen = await options.getAttribute('open') !== null
  if (!wasOpen) await summary.click()
  try {
    await action()
  } finally {
    if (!wasOpen) await summary.click()
  }
}

async function jump(page, value) {
  await withPlaybackOptions(page, () => step(page).selectOption(value))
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
    assert.ok(await child.isVisible())
    await activate(page, toggle, settings)
    assert.equal(await child.isVisible(), false)
    assert.equal(await parent.getAttribute('aria-pressed'), 'true')
    await activate(page, parent, settings)
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    assert.ok(await child.isVisible())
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
    const labelCrossings = await diagram(page).evaluate(svg => {
      const labels = Array.from(svg.querySelectorAll('.map-device text, .map-region'), label => label.getBoundingClientRect())
      return Array.from(svg.querySelectorAll('[data-edge]')).filter(path => {
        const matrix = path.getScreenCTM()
        const length = path.getTotalLength()
        for (let offset = 0; offset <= length; offset++) {
          const { x, y } = path.getPointAtLength(offset).matrixTransform(matrix)
          if (labels.some(label => x > label.left && x < label.right && y > label.top && y < label.bottom)) return true
        }
        return false
      }).map(path => path.dataset.edge)
    })
    assert.deepEqual(labelCrossings, [], `${name} lines must clear the labels`)
    if (id === 'portfolio') {
      const gap = await diagram(page).locator('[data-edge="portfolioApi/oracle"]').evaluate(path => {
        const label = path.ownerSVGElement.querySelector('[data-node="auth"] text').getBoundingClientRect()
        const screen = path.getScreenCTM()
        const length = path.getTotalLength()
        let nearest = Infinity
        for (let offset = 0; offset <= length; offset++) {
          const { x, y } = path.getPointAtLength(offset).matrixTransform(screen)
          nearest = Math.min(nearest, Math.hypot(Math.max(label.left - x, 0, x - label.right), Math.max(label.top - y, 0, y - label.bottom)))
        }
        return nearest
      })
      assert.ok(gap > 6, `Portfolio DB connection must clear the Auth Server label, measured ${gap}px`)
    }
    await saveViewport(page, `overview-${id}`, settings, true)
    await activate(page, child, settings)
    await step(page).waitFor({ state: 'attached' })
    await withPlaybackOptions(page, () => activate(page, button(page, '처음으로'), settings))
    assert.equal(await step(page).inputValue(), '0')
    assert.equal(await parent.getAttribute('aria-pressed'), 'false')
    assert.equal(await child.getAttribute('aria-pressed'), 'true')
    assert.equal(await parent.evaluate(el => document.getElementById(el.getAttribute('aria-describedby')).textContent), `선택한 요청 · ${requestName}`)
    await verifyScene(page, ['browser'], [])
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
    assert.equal(await child.isVisible(), true)
    await verifyIdle(page)
    if (index === 1) await saveViewport(page, 'overview-reopened', settings, true)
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

async function verifyLaboratory(page, settings) {
  const lab = page.getByRole('region', { name: '실험실' })
  const cover = lab.getByRole('link', { name: '서버 뒷면 베타 체험하기', exact: true })
  await cover.waitFor()
  assert.ok(await lab.getByRole('heading', { name: '서버 뒷면', exact: true }).isVisible())
  assert.equal(await cover.getAttribute('href'), path)
  assert.equal(await cover.locator('.lab-stamp').innerText(), 'Beta · 체험하기')
  assert.equal(await cover.locator('a').count(), 0)
  const closed = lab.locator('.lab-cover-closed')
  assert.deepEqual(await closed.locator('.lab-stamp').allTextContents(), ['작업 중', '검증 중', '구상 중'])
  assert.deepEqual(await closed.locator('.lab-tape').allTextContents(), Array(3).fill('체험 준비 중'))
  assert.equal(await closed.getByRole('link').count(), 0)

  const layout = await lab.locator('.lab-item').evaluateAll(cards => cards.map(card => {
    const cover = card.querySelector('.lab-cover')
    const { width, height } = cover.getBoundingClientRect()
    return {
      fillsCard: Math.abs(width - card.getBoundingClientRect().width) < 1,
      overflow: card.scrollWidth > card.clientWidth || cover.scrollWidth > cover.clientWidth,
      height,
      display: getComputedStyle(cover).display,
    }
  }))
  assert.equal(layout.length, 6)
  assert.equal(await lab.getByRole('link', { name: 'Ethos 베타 체험하기', exact: true }).getAttribute('href'), '/lab/ethos')
  assert.equal(await lab.getByRole('link', { name: 'Serendipity 베타 체험하기', exact: true }).getAttribute('href'), '/lab/serendipity')
  assert.ok(layout.every(card => card.fillsCard && !card.overflow && card.height === layout[0].height && card.display === 'grid'),
    'all laboratory thumbnails must fill their cards and use the shared height')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))

  const mapCard = lab.locator('.lab-server-map')
  const repositories = [['GitOps', 'server'], ['Terraform', 'terraform']]
  assert.equal(await mapCard.getByRole('link').count(), 3)
  if (!settings.isMobile) await cover.focus()
  for (const [name, repo] of repositories) {
    const link = mapCard.getByRole('link', { name: `${name} 저장소 (새 창)`, exact: true })
    const url = `https://github.com/yw7148/${repo}`
    assert.equal(await link.getAttribute('href'), url)
    assert.equal(await link.getAttribute('target'), '_blank')
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer')
    assert.equal(await link.locator('svg').getAttribute('aria-hidden'), 'true')
    if (!settings.isMobile) {
      await page.keyboard.press('Tab')
      assert.ok(await link.evaluate(el => el === document.activeElement && el.matches(':focus-visible') &&
        getComputedStyle(el).outlineStyle !== 'none' && parseFloat(getComputedStyle(el).outlineWidth) > 0))
    }
  }
  if (!settings.isMobile) {
    await page.keyboard.press('Tab')
    assert.ok(await lab.getByRole('link', { name: 'Ethos 베타 체험하기', exact: true })
      .evaluate(el => el === document.activeElement))
    for (const [name, repo] of repositories) {
      const url = `https://github.com/yw7148/${repo}`
      await page.context().route(url, route => route.fulfill({ body: name }), { times: 1 })
      const opening = page.waitForEvent('popup')
      await mapCard.getByRole('link', { name: `${name} 저장소 (새 창)`, exact: true }).click()
      const opened = await opening
      await opened.waitForURL(url)
      assert.equal(await opened.evaluate(() => window.opener), null)
      assert.equal(page.url(), origin + '/#lab')
      await opened.close()
    }
    await cover.click()
    await page.waitForURL('**' + path)
    await page.goBack()
    await cover.focus()
    await page.keyboard.press('Enter')
  } else await cover.tap()
  await page.waitForURL('**' + path)
}

async function verifyScene(page, expectedNodes, expectedEdges, response = false) {
  const map = diagram(page)
  await page.waitForFunction(({ nodes, edges, response }) => {
    const svg = document.querySelector('.server-map-diagram')
    return svg?.querySelectorAll('[data-node]').length === nodes && svg.querySelectorAll('[data-edge]').length === edges &&
      Boolean(svg.querySelector('[data-edge][data-direction="response"]')) === response
  }, { nodes: expectedNodes.length, edges: expectedEdges.length, response })
  const stage = await map.evaluate(el => ({
    groups: el.querySelectorAll('.map-zone, .map-region').length,
    latent: el.querySelectorAll('.map-wire-dim, .map-device-dim').length,
    nodes: [...el.querySelectorAll('[data-node]')].map(node => {
      const text = [...node.querySelector('text').childNodes].map(part => part.textContent.trim()).filter(Boolean).join(' ')
      return [node.dataset.node, text, node.getAttribute('tabindex'), node.getAttribute('aria-label')]
    }),
    edges: [...el.querySelectorAll('[data-edge]')].map(edge => [edge.dataset.edge, edge.dataset.toward, edge.dataset.direction]),
  }))
  assert.equal(stage.groups, 0)
  assert.equal(stage.latent, 0)
  assert.deepEqual(stage.nodes.map(([id]) => id).sort(), [...expectedNodes].sort())
  assert.ok(stage.nodes.every(([, name, focus, accessibleName]) => name && focus === '0' && accessibleName === name + ' 역할 보기'))
  assert.deepEqual(stage.edges.map(([name]) => name).sort(), [...expectedEdges].sort())
  const ends = stage.edges.filter(([, , direction]) => direction === 'response')
  for (const [edge, toward, direction] of stage.edges) {
    assert.equal(toward, edge.split('/')[direction === 'response' ? 0 : 1])
  }
  if (response) assert.equal(ends.length, expectedEdges.filter(edge => !edge.startsWith('entrantB/')).length)
  else assert.equal(ends.length, 0)
  return stage
}

async function verifyTraceFits(page) {
  const fit = await page.locator('.map-trace').evaluate(el => {
    const svg = el.querySelector('svg.server-map-diagram')
    const box = svg.getBoundingClientRect()
    const labels = [...svg.querySelectorAll('.map-device text')].map(label => label.getBoundingClientRect())
    const controls = el.querySelector('.map-actions').getBoundingClientRect()
    const description = el.querySelector('.map-current').getBoundingClientRect()
    const intersects = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
    return {
      clipped: labels.some(label => label.left < box.left - 1 || label.right > box.right + 1 ||
        label.top < box.top - 1 || label.bottom > box.bottom + 1),
      labelsOverlap: labels.some((label, index) => labels.slice(index + 1).some(other => intersects(label, other))),
      controlsOverlap: intersects(controls, box) || intersects(description, box),
      primaryOnOneRow: new Set([...el.querySelectorAll('.map-actions button')].map(button => button.getBoundingClientRect().top)).size === 1,
      overflow: document.documentElement.scrollWidth > innerWidth,
      controlsVisibleWithMap: innerWidth > 700 || (box.top >= -1 && description.top >= -1 && controls.bottom <= innerHeight + 1),
    }
  })
  assert.deepEqual(fit, { clipped: false, labelsOverlap: false, controlsOverlap: false, primaryOnOneRow: true, overflow: false, controlsVisibleWithMap: true })
}

async function verifyFirstPlayback(page, settings, choose, press, probes) {
  const quiet = settings.reducedMotion === 'reduce'
  const replay = button(page, '다시 보기')
  const pause = button(page, '일시정지')
  const waitPastStep = () => page.waitForTimeout(1200)
  // Push the diagram below the viewport before selecting the request.
  const spacer = await page.addStyleTag({ content: '.map-trace-diagram { margin-top: 120vh !important }' })
  await choose('인증', '로그인 상태 확인')
  assert.ok(await diagram(page).evaluate(el => el.getBoundingClientRect().top >= innerHeight))
  await waitPastStep()
  await verifyScene(page, ['browser'], [])
  await spacer.evaluate(el => el.remove())
  await diagram(page).scrollIntoViewIfNeeded()
  if (quiet) {
    await replay.waitFor({ timeout: 2000 })
    assert.equal(await packet(page).getAttribute('visibility'), 'hidden')
  } else {
    await page.locator('.map-trace[data-stage="1"]').waitFor()
    await pause.waitFor()
    await replay.waitFor()
  }
  await verifyScene(page, ['browser', 'edge', 'traefik', 'auth', 'oracle'],
    ['browser/edge', 'edge/traefik', 'traefik/auth', 'auth/oracle'], true)
  await press('인증 요청')
  await press('인증 요청')
  await activate(page, option(page, '로그인 상태 확인'), settings)
  await press('Recast')
  await press('Recast 닫기')
  await page.locator('.starter-settings').waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.activeElement?.classList.contains('starter-trigger'))
  await verifyDockTheme(page, settings)
  await diagram(page).scrollIntoViewIfNeeded()
  await waitPastStep()
  assert.equal(await step(page).inputValue(), '5')
  assert.ok(await replay.isVisible())
  await press('다시 보기')
  await page.locator('.map-trace[data-stage="1"]').waitFor()
  await press('일시정지')
  const paused = await step(page).inputValue()
  await press('인증 요청')
  await press('인증 요청')
  await waitPastStep()
  assert.equal(await step(page).inputValue(), paused)
  assert.ok(await button(page, '자동 재생').isVisible())
  await press('자동 재생')
  await choose('Blog', 'RSS 피드')
  await choose('인증', '로그인 상태 확인')
  if (!quiet) {
    await page.locator('.map-trace[data-stage="1"]').waitFor()
    await press('API 계약 체험')
    const pausedAt = await step(page).inputValue()
    await press('API 계약 체험 닫기')
    await waitPastStep()
    assert.equal(await step(page).inputValue(), pausedAt)
    assert.ok(await button(page, '자동 재생').isVisible())
  }
  await jump(page, '2')
  await waitPastStep()
  assert.equal(await step(page).inputValue(), '2')
  assert.ok(await button(page, 'Traefik 역할 보기').isVisible())
  assert.ok(await button(page, '자동 재생').isVisible())
  assert.equal(probes.length, 0)
}

async function verifyModal(page, settings, requests) {
  const node = button(page, 'Traefik 역할 보기')
  const auto = button(page, '자동 재생')
  await activate(page, auto, settings)
  const phase = await step(page).inputValue()
  await activate(page, node, settings)
  const panel = details(page)
  await panel.waitFor()
  const restoreFocus = () => page.waitForFunction(() => document.activeElement?.dataset.node === 'traefik')
  assert.equal(await panel.evaluate(el => el.matches(':modal')), true)
  assert.match(await panel.innerText(), /요청 주소에 따라 전달할 곳을 정해요.*Traefik이 인증 요청을 Auth Server에 바로 전달합니다.*Cloudflare.*Auth Server/s)
  assert.equal(await panel.getByRole('link', { name: '공개 자료', exact: true }).getAttribute('href'),
    'https://github.com/yw7148/server/blob/main/apps/auth-server/base/ingress.yaml')
  if (!settings.isMobile) {
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab')
      assert.ok(await panel.evaluate(el => el.contains(document.activeElement)))
    }
  }
  const pausedPacket = await packet(page).getAttribute('transform')
  await page.waitForTimeout(1100)
  assert.equal(await packet(page).getAttribute('transform'), pausedPacket)
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.equal(await step(page).inputValue(), phase)
  await restoreFocus()
  assert.ok(await auto.isVisible())
  await activate(page, node, settings)
  await activate(page, button(panel, '역할 설명 닫기'), settings)
  await panel.waitFor({ state: 'hidden' })
  await restoreFocus()
  await activate(page, node, settings)
  if (settings.isMobile) await page.touchscreen.tap(3, 3)
  else await page.mouse.click(3, 3)
  await panel.waitFor({ state: 'hidden' })
  await restoreFocus()
  assert.equal(await step(page).inputValue(), phase)
  assert.deepEqual(requests, [])
}

async function verifyStaleMeasurement(page, settings) {
  const gate = Promise.withResolvers()
  const url = probe + '?service=blog'
  let sends = 0
  await page.route(url, async route => {
    sends++
    await gate.promise
    await route.fulfill({ json: { ...report, durationMs: 1987 } })
  })
  // Let a cancelled measurement finish so that the stale response guard is exercised.
  await page.evaluate(() => {
    const fetch = window.fetch
    window.fetch = (input, init) => {
      window.fetch = fetch
      init.signal.addEventListener('abort', () => { document.documentElement.dataset.probeAborted = 'true' }, { once: true })
      return fetch(input, { ...init, signal: undefined })
    }
  })
  try {
    await activate(page, button(page, 'Blog'), settings)
    await opened(page, 'Blog')
    await activate(page, option(page, 'RSS 피드'), settings)
    const sent = page.waitForRequest(url)
    await activate(page, button(page, '실측 보내기'), settings)
    await sent
    await button(page, '측정 중').evaluate(el => el.click())
    const late = page.waitForResponse(url)
    await activate(page, button(page, 'DevHub'), settings)
    assert.equal(await page.locator('html').getAttribute('data-probe-aborted'), 'true')
    gate.resolve()
    assert.equal((await (await late).json()).durationMs, 1987)
    assert.equal(sends, 1)
    await verifyIdle(page)
    await opened(page, 'DevHub')
    await activate(page, option(page, '공개 메모 조회'), settings)
    await verifyScene(page, ['browser'], [])
    assert.equal(await page.locator('[data-result]').count(), 0)
  } finally {
    gate.resolve()
  }
}

const representativeCopy = {
  '로그인 상태 확인': [
    ['출발 브라우저', '브라우저에서 기존 로그인 세션을 복구하는 예시입니다.'],
    ['전달 브라우저 → Cloudflare', '브라우저가 로그인 상태 확인 요청을 Cloudflare로 보냅니다.'],
    ['전달 Cloudflare → Traefik', 'Cloudflare가 로그인 상태 확인 요청을 Traefik에 보냅니다.'],
    ['전달 Traefik → Auth Server', 'Traefik이 인증 요청을 Auth Server에 바로 전달합니다.'],
    ['전달 Auth Server → Oracle DB', 'Auth Server가 Oracle DB에 예시 계정과 권한 조회를 요청합니다.'],
    ['응답 브라우저로 돌아오는 경로', 'Auth Server의 로그인 확인 응답이 Traefik과 Cloudflare를 거쳐 브라우저로 돌아옵니다.'],
  ],
  '프로젝트 목록': [
    ['출발 브라우저', '브라우저에서 공개 프로젝트 목록 조회를 시작합니다.'],
    ['전달 브라우저 → 실험실 중계', '브라우저가 실험실 중계에 공개 프로젝트 목록 조회를 요청합니다.'],
    ['전달 실험실 중계 → Cloudflare', '실험실 중계가 프로젝트 목록 요청을 Cloudflare로 보냅니다.'],
    ['전달 Cloudflare → Traefik', 'Cloudflare가 프로젝트 목록 요청을 Traefik에 전달합니다.'],
    ['전달 Traefik → Portfolio Gateway', 'Traefik이 프로젝트 목록 요청을 Portfolio Gateway로 전달합니다.'],
    ['전달 Portfolio Gateway → Portfolio API', 'Portfolio Gateway가 프로젝트 목록 요청을 Portfolio API에 전달합니다.'],
    ['응답 브라우저로 돌아오는 경로', 'Portfolio API의 목록 응답이 Gateway, Traefik, Cloudflare와 실험실 중계를 거쳐 브라우저로 돌아옵니다.'],
  ],
  '같은 좌석 동시 시도': [
    ['출발 예매자 A · 예매자 B', '예매자 A와 B가 같은 합성 좌석 A-07을 고릅니다.'],
    ['전달 예매자 A · 예매자 B → 콘서트 앱', '예매자 A와 B가 같은 좌석의 선점을 콘서트 앱에 동시에 요청합니다.'],
    ['전달 콘서트 앱 → 좌석 잠금', '콘서트 앱이 두 요청을 좌석 잠금으로 보내면 A가 잠금을 얻고 B는 여기서 중단됩니다.'],
    ['전달 좌석 잠금 → 예매 좌석', '좌석 잠금을 얻은 A의 선점만 예매 좌석에 반영됩니다.'],
    ['응답 예매자 A에게 돌아오는 경로', 'A-07 임시 선점 결과가 좌석 잠금 구간과 콘서트 앱을 거쳐 예매자 A에게 돌아옵니다.'],
  ],
}

async function verifyStepCopy(page, choose) {
  const remaining = [
    ['DevHub', '공개 메모 조회', [/브라우저가 실험실 중계/, /실험실 중계가 공개 메모 요청을 Cloudflare/, /Cloudflare Tunnel.*DevHub Gateway/, /DevHub Gateway가.*DevHub API에/]],
    ['DevHub', '비로그인 작업실 접근', [/브라우저가.*Cloudflare/, /Cloudflare Tunnel.*DevHub Gateway가 거절/]],
    ['DevHub', 'AI 동료에게 질문', [/브라우저가.*Cloudflare/, /Cloudflare Tunnel.*DevHub Gateway에/, /DevHub Gateway가.*DevHub API에/, /DevHub API가 Hermes에/]],
    ['Blog', 'RSS 피드', [/브라우저가 실험실 중계에/, /실험실 중계가.*Blog RSS에/]],
    ['콘서트 예약', '대기열 입장', [/브라우저가 콘서트 앱에/, /콘서트 앱이 대기열에/]],
    ['콘서트 예약', '좌석 임시 선점', [/브라우저가 콘서트 앱에/, /콘서트 앱이.*좌석 잠금/, /잠금으로.*예매 좌석에 함께 반영/]],
    ['콘서트 예약', '결제로 예약 확정', [/브라우저가 콘서트 앱에/, /콘서트 앱이.*예약 결제 단계/, /예약 결제가 예매 좌석의 확정 상태에 반영/]],
    ['단지네', '입주민 인증', [/브라우저가 단지네 앱에/, /단지네 앱이.*입주민 확인 단계/]],
    ['단지네', '방문 차량 등록', [/브라우저가 단지네 앱에/, /단지네 앱이.*입주민인지 확인/, /입주민 확인을 통과한.*방문 차량 등록 기능으로 전달/]],
    ['단지네', '관리비 납부', [/브라우저가 단지네 앱에/, /단지네 앱이.*입주민인지 확인/, /입주민 확인을 통과한.*관리비 납부 기능으로 전달/]],
  ]
  const routes = [['인증', '로그인 상태 확인'], ['Portfolio', '프로젝트 목록'], ['콘서트 예약', '같은 좌석 동시 시도'], ...remaining]
  const copies = []
  for (const [service, request, transfers] of routes) {
    await choose(service, request)
    const count = await step(page).locator('option').count()
    const stages = []
    await withPlaybackOptions(page, async () => {
      for (let index = 0; index < count; index++) {
        await step(page).selectOption(String(index))
        await page.locator(`.map-trace[data-stage="${index}"]`).waitFor()
        const copy = await stepCopy(page)
        assert.ok(copy.sentence, `${request} 단계 ${index + 1}`)
        stages.push({ stage: index + 1, ...copy })
      }
    })
    if (transfers) {
      assert.equal(count, transfers.length + 2, request)
      assert.equal(stages[0].title, '출발 브라우저', request)
      assert.equal(stages.at(-1).title, '응답 브라우저로 돌아오는 경로', request)
      assert.match(stages.at(-1).sentence, /브라우저로 돌아옵니다\.$|브라우저에 표시됩니다\.$/, request)
      for (const [index, expected] of transfers.entries()) {
        assert.match(stages[index + 1].title, /^전달 .+ → .+$/, request)
        assert.match(stages[index + 1].sentence, expected, `${request} 단계 ${index + 2}`)
      }
    } else {
      assert.deepEqual(stages.map(({ title, sentence }) => [title, sentence]), representativeCopy[request], request)
    }
    copies.push({ request, stages })
  }
  if (capture) await writeFile(join(capture, 'step-copy.json'), JSON.stringify(copies, null, 2) + '\n')
  console.log(`Step copy: ${copies.length} requests, ${copies.reduce((sum, request) => sum + request.stages.length, 0)} visible descriptions`)
}

async function verifyDockTheme(page, settings) {
  const dock = page.getByRole('navigation', { name: '사이트 메뉴' })
  const more = dock.locator('summary')
  const theme = button(dock, '테마 전환')
  const surface = page.locator('.map-workspace')
  const initial = settings.colorScheme
  const alternate = initial === 'dark' ? 'light' : 'dark'
  await page.locator(`html.${initial}`).waitFor({ state: 'attached' })
  const background = await surface.evaluate(el => getComputedStyle(el).backgroundColor)
  assert.equal(await dock.getByRole('link', { name: '작업실', exact: true }).getAttribute('aria-current'), 'location')
  await activate(page, more, settings)
  await activate(page, theme, settings)
  await page.locator(`html.${alternate}`).waitFor({ state: 'attached' })
  assert.notEqual(await surface.evaluate(el => getComputedStyle(el).backgroundColor), background)
  await activate(page, theme, settings)
  await page.locator(`html.${initial}`).waitFor({ state: 'attached' })
  await activate(page, more, settings)
  assert.equal(await theme.isVisible(), false)
}

async function verify(browser, name, settings, navigationChecks = false) {
  const context = await browser.newContext(settings)
  try {
    await context.addInitScript(theme => localStorage.setItem('theme', theme), settings.colorScheme)
    await context.route(devhubEndpoint, route => route.fulfill({ json: [] }))
    const probes = []
    await context.route(url => url.origin + url.pathname === probe, route => {
      probes.push(route.request())
      return live ? route.continue() : route.fulfill({ json: report })
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const press = name => {
      const action = () => activate(page, button(page, name), settings)
      return ['처음으로', '현재 단계 다시 재생'].includes(name) ? withPlaybackOptions(page, action) : action()
    }
    const choose = async (name, child) => {
      await press(name)
      assert.equal(await disclosure(page, name).getAttribute('aria-expanded'), 'true')
      await activate(page, option(page, child), settings)
      await page.getByRole('heading', { name: child, exact: true }).waitFor()
    }

    if (navigationChecks) {
      await page.goto(origin + '/#lab')
      await verifyLaboratory(page, settings)
      await diagram(page).waitFor()
      await verifyDockTheme(page, settings)
      const original = await geometry(page)
      const node = button(page, 'Traefik 역할 보기')
      await activate(page, node, settings)
      await details(page).waitFor()
      assert.equal(await details(page).getByRole('region', { name: '이 요청에서 한 일' }).count(), 0)
      await activate(page, button(details(page), '역할 설명 닫기'), settings)
      await details(page).waitFor({ state: 'hidden' })
      await verifyOverviews(page, settings, original)
    } else {
      await page.goto(origin + path)
    }

    await verifyFirstPlayback(page, settings, choose, press, probes)
    await press('처음으로')
    assert.equal(await details(page).count(), 0)
    await verifyScene(page, ['browser'], [])
    await verifyTraceFits(page)
    await saveViewport(page, 'login-start-' + name + '-' + settings.colorScheme, settings)
    await press('다음')
    await verifyScene(page, ['browser', 'edge'], ['browser/edge'])
    await press('다음')
    await verifyScene(page, ['browser', 'edge', 'traefik'], ['browser/edge', 'edge/traefik'])
    assert.deepEqual(Object.values(await stepCopy(page)), representativeCopy['로그인 상태 확인'][2])
    await verifyTraceFits(page)
    await press('일시정지')
    await saveViewport(page, 'login-middle-' + name + '-' + settings.colorScheme, settings)
    await verifyModal(page, settings, probes)
    await activate(page, button(page, 'Traefik 역할 보기'), settings)
    await details(page).waitFor()
    await saveViewport(page, 'login-modal-' + name + '-' + settings.colorScheme, settings)
    await activate(page, button(details(page), '역할 설명 닫기'), settings)
    await details(page).waitFor({ state: 'hidden' })

    await press('현재 단계 다시 재생')
    assert.equal(await step(page).inputValue(), '2')
    if (settings.reducedMotion === 'reduce') assert.equal(await packet(page).getAttribute('visibility'), 'hidden')
    else await page.locator('.map-packet[visibility="visible"]').waitFor()
    await button(page, '자동 재생').waitFor()
    assert.equal(await step(page).inputValue(), '2')
    await press('이전')
    await verifyScene(page, ['browser', 'edge'], ['browser/edge'])
    assert.deepEqual(Object.values(await stepCopy(page)), representativeCopy['로그인 상태 확인'][1])
    assert.equal(await button(page, 'Traefik 역할 보기').count(), 0)
    await press('자동 재생')
    await page.getByRole('status').filter({ hasText: 'HTTP 200' }).waitFor()
    await button(page, '다시 보기').waitFor()
    await verifyScene(page, ['browser', 'edge', 'traefik', 'auth', 'oracle'],
      ['browser/edge', 'edge/traefik', 'traefik/auth', 'auth/oracle'], true)
    assert.deepEqual(Object.values(await stepCopy(page)), representativeCopy['로그인 상태 확인'][5])
    await verifyTraceFits(page)
    await saveViewport(page, 'login-final-' + name + '-' + settings.colorScheme, settings)
    await press('처음으로')
    await verifyScene(page, ['browser'], [])
    assert.equal(await button(page, '실측 보내기').count(), 0)

    await choose('Portfolio', '프로젝트 목록')
    assert.equal(probes.length, 0)
    await saveViewport(page, 'portfolio-start-' + name + '-' + settings.colorScheme, settings)
    await jump(page, { label: 'Portfolio Gateway' })
    await verifyScene(page, ['browser', 'probe', 'edge', 'traefik', 'portfolioGateway'],
      ['browser/probe', 'probe/edge', 'edge/traefik', 'traefik/portfolioGateway'])
    assert.deepEqual(Object.values(await stepCopy(page)), representativeCopy['프로젝트 목록'][4])
    await verifyTraceFits(page)
    await saveViewport(page, 'portfolio-middle-' + name + '-' + settings.colorScheme, settings)
    await press('실측 보내기')
    await reading(page, 'success')
    assert.equal(probes.length, 1)
    assert.equal(probes[0].method(), 'GET')
    assert.equal((await probes[0].allHeaders()).authorization, undefined)
    assert.equal((await probes[0].allHeaders()).cookie, undefined)
    assert.match(probes[0].url(), /service=portfolio$/)
    assert.equal(await step(page).inputValue(), '4')
    assert.match(await page.locator('.map-measure-note').innerText(), /내부 구간은 설명용/)
    const stageBeforeRecast = await step(page).inputValue()
    await press('Recast')
    const recast = page.getByRole('dialog', { name: 'Recast', exact: true })
    await recast.waitFor()
    assert.equal(await recast.getByLabel('범위', { exact: true }).inputValue(), 'request:portfolio')
    await activate(page, button(recast, 'Recast 닫기'), settings)
    await recast.waitFor({ state: 'hidden' })
    assert.equal(await step(page).inputValue(), stageBeforeRecast)
    await jump(page, { label: '브라우저에 응답' })
    await verifyScene(page, ['browser', 'probe', 'edge', 'traefik', 'portfolioGateway', 'portfolioApi'],
      ['browser/probe', 'probe/edge', 'edge/traefik', 'traefik/portfolioGateway', 'portfolioGateway/portfolioApi'], true)
    assert.deepEqual(Object.values(await stepCopy(page)), representativeCopy['프로젝트 목록'][6])
    await verifyTraceFits(page)
    await saveViewport(page, 'portfolio-final-' + name + '-' + settings.colorScheme, settings)
    await press('처음으로')
    await verifyScene(page, ['browser'], [])
    assert.equal(probes.length, 1)

    await page.goto(origin + path + '?project=concert-reservation')
    await page.getByRole('heading', { name: '대기열 입장', exact: true }).waitFor()
    assert.equal(await option(page, '대기열 입장').getAttribute('aria-pressed'), 'true')
    await button(page, '다시 보기').waitFor()
    assert.equal(await step(page).inputValue(), '3')
    await activate(page, option(page, '같은 좌석 동시 시도'), settings)
    await press('처음으로')
    await verifyScene(page, ['entrantA', 'entrantB'], [])
    await saveViewport(page, 'conflict-start-' + name + '-' + settings.colorScheme, settings)
    await press('다음')
    await verifyScene(page, ['entrantA', 'entrantB', 'concertApp'], ['entrantA/concertApp', 'entrantB/concertApp'])
    if (settings.reducedMotion !== 'reduce') await page.locator('.map-packet-rival[visibility="visible"]').waitFor()
    await jump(page, { label: '좌석 잠금' })
    await page.locator('.map-trace[data-stage="2"]').waitFor()
    await saveViewport(page, 'conflict-middle-' + name + '-' + settings.colorScheme, settings)
    await jump(page, { label: '예매자 A에게 응답' })
    const finale = await verifyScene(page, ['entrantA', 'entrantB', 'concertApp', 'seatLock', 'concertSeat'],
      ['entrantA/concertApp', 'entrantB/concertApp', 'concertApp/seatLock', 'seatLock/concertSeat'], true)
    assert.deepEqual(await page.locator('.map-race-result').allTextContents(), ['✓ 선점', '× 거절'])
    assert.equal(await button(page, '예매자 A 역할 보기').getAttribute('aria-describedby'), 'map-outcome-entrantA')
    assert.equal(await button(page, '예매자 B 역할 보기').getAttribute('aria-describedby'), 'map-outcome-entrantB')
    assert.ok(finale.edges.some(([edge, toward, dir]) => edge === 'entrantA/concertApp' && toward === 'entrantA' && dir === 'response'))
    assert.deepEqual(Object.values(await stepCopy(page)), representativeCopy['같은 좌석 동시 시도'][4])
    assert.equal(await page.getByRole('list', { name: '예시 성공과 거절' }).getAttribute('data-complete'), 'true')
    await verifyTraceFits(page)
    await saveViewport(page, 'conflict-final-' + name + '-' + settings.colorScheme, settings)
    await choose('단지네', '입주민 인증')
    await page.waitForURL('**?project=danjine')
    await press('처음으로')
    await verifyScene(page, ['browser'], [])
    await page.goBack()
    await page.getByRole('heading', { name: '대기열 입장', exact: true }).waitFor()
    await press('처음으로')
    await verifyScene(page, ['browser'], [])
    assert.equal(probes.length, 1)
    if (navigationChecks && !settings.isMobile && !live) {
      await verifyStaleMeasurement(page, settings)
      await verifyStepCopy(page, choose)
      assert.equal(probes.length, 1, 'reviewing every step must not send a request')
    }
    assert.deepEqual(errors, [])
    console.log(name, settings.colorScheme, settings.reducedMotion ?? 'motion',
      'login 1/0 → 3/2 → 5/4, Portfolio 1/0 → 5/4 → 6/5 and one send, seat conflict 2/0 → 3/2 → 5/4 and A return, modal and history passed')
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
    await jump(page, '1')
    await page.locator('.map-trace[data-stage="1"]').waitFor()
    assert.deepEqual(await stepCopy(page), {
      title: '전달 브라우저 → Cloudflare', sentence: '브라우저가 공개 메모 목록의 HEAD 요청을 Cloudflare로 보냅니다.',
    })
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
    const laptop = { viewport: { width: 1280, height: 800 }, colorScheme: 'light' }
    const phone = { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, colorScheme: 'light' }
    const widePhone = { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, colorScheme: 'light' }
    const check = async jobs => {
      const results = await Promise.allSettled(jobs)
      const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
      if (errors.length) throw new AggregateError(errors)
    }
    await check([
      verify(desktop, 'desktop', laptop, true),
      verify(mobile, 'mobile320', phone, true),
      verifyDirect(desktop, 'Chromium desktop', laptop),
    ])
    await check([
      verify(desktop, 'desktop', { ...laptop, colorScheme: 'dark', reducedMotion: 'reduce' }),
      verify(mobile, 'mobile320', { ...phone, colorScheme: 'dark', reducedMotion: 'reduce' }),
      verify(mobile, 'mobile390', { ...widePhone, colorScheme: 'dark' }),
      verify(mobile, 'mobile390', widePhone),
    ])
  } finally {
    await Promise.all([desktop.close(), mobile.close()])
  }
} finally {
  if (server) await new Promise(resolve => server.httpServer.close(resolve))
}
