// iPhone-sized WebKit against loopback OIDC and Gateway fixtures only.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { setTimeout } from 'node:timers/promises'
import { stringify } from 'lossless-json'
import { webkit } from 'playwright'
import { createServer as createVite } from 'vite'
import { createWorkshopFixture, scrumProposal } from './workshop-fixture.mjs'

const accessTokens = { owner: 'synthetic-pwa-owner', member: 'synthetic-pwa-member' }
const issuedTokens = new Map()
let tokenNumber = 0
let silentSessionEnded = false
let differentSilentSubject = false
let rejectNextDecision = false
let decisionRequests = 0
let forbiddenTokenNumber = Infinity
const silentRequests = []
const notes = ['합성 모바일 진행 안건', '합성 모바일 보류 안건'].map((memo, index) => ({
  id: BigInt(index + 1), memo, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
}))
const tasks = []
const workshop = createWorkshopFixture((_, text) => {
  const task = { id: 1, state: 'running', created: null, messages: [{ task: 1, role: 'user', content: text }] }
  tasks.push(task)
  return task
})

let appOrigin, fixtureOrigin, authorization, vite, browser
const json = (res, status, payload) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(stringify(payload))
const jwtPart = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const fixture = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', appOrigin ?? '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
  res.setHeader('Cache-Control', 'no-store')
  if (req.method === 'OPTIONS') return res.writeHead(204).end()
  const { pathname, searchParams } = new URL(req.url, fixtureOrigin)
  const ssoAccount = req.headers.cookie?.match(/(?:^|; )fixture-account=(owner|member)(?:;|$)/)?.[1]
  const payload = async () => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    return Buffer.concat(chunks).toString()
  }
  if (pathname === '/.well-known/openid-configuration') return json(res, 200, {
    issuer: fixtureOrigin, authorization_endpoint: fixtureOrigin + '/authorize', token_endpoint: fixtureOrigin + '/token',
  })
  if (pathname === '/authorize') {
    if (searchParams.get('redirect_uri') !== appOrigin + '/auth/callback' || searchParams.get('code_challenge_method') !== 'S256' ||
      !searchParams.get('state') || !searchParams.get('code_challenge')) return json(res, 400, {})
    authorization = searchParams
    if (searchParams.get('prompt') === 'none') {
      const hint = searchParams.get('id_token_hint')
      const subject = hint && JSON.parse(Buffer.from(hint.split('.')[1], 'base64url')).sub
      silentRequests.push({ hasMatchingHint: subject === 'synthetic-' + ssoAccount })
      if (silentSessionEnded || !ssoAccount || (hint && subject !== 'synthetic-' + ssoAccount)) {
        const callback = new URL(authorization.get('redirect_uri'))
        callback.searchParams.set('state', authorization.get('state'))
        callback.searchParams.set('error', 'login_required')
        return res.writeHead(302, { Location: callback.href }).end()
      }
      return res.writeHead(302, { Location: '/select?account=' + ssoAccount }).end()
    }
    if (searchParams.get('prompt') !== 'select_account') {
      return res.writeHead(302, { Location: '/select?account=' + (ssoAccount ?? 'member') }).end()
    }
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(
      '<!doctype html><meta name="viewport" content="width=device-width">' +
      '<p>합성 계정 선택</p><a href="/select?account=owner">합성 관리자</a> <a href="/select?account=member">합성 일반 계정</a>',
    )
  }
  if (pathname === '/select') {
    const account = searchParams.get('account')
    if (!Object.hasOwn(accessTokens, account)) return json(res, 400, {})
    const callback = new URL(authorization.get('redirect_uri'))
    callback.searchParams.set('state', authorization.get('state'))
    callback.searchParams.set('code', 'fixture-' + account)
    return res.writeHead(302, { Location: callback.href, 'Set-Cookie': `fixture-account=${account}; Path=/; HttpOnly; SameSite=Lax` }).end()
  }
  if (pathname === '/token') {
    const form = new URLSearchParams(await payload())
    const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
    const account = form.get('code')?.match(/^fixture-(owner|member)$/)?.[1]
    if (!account || challenge !== authorization?.get('code_challenge')) return json(res, 400, {})
    const subject = differentSilentSubject && authorization.get('prompt') === 'none' ? 'different-owner' : account
    const claims = { sub: 'synthetic-' + subject, nonce: authorization.get('nonce') ?? undefined }
    const token = accessTokens[account] + '-' + ++tokenNumber
    issuedTokens.set('Bearer ' + token, { account, number: tokenNumber })
    return json(res, 200, { access_token: token, token_type: 'Bearer', expires_in: 300,
      id_token: [jwtPart({ alg: 'none' }), jwtPart(claims), ''].join('.') })
  }
  if (pathname === '/api/public/notes') return json(res, 200, [])
  const token = issuedTokens.get(req.headers.authorization)
  if (!token) return json(res, 401, {})
  if (token.account !== 'owner' || token.number >= forbiddenTokenNumber) return json(res, 403, {})
  if (pathname === '/api/tasks') return json(res, 200, tasks)
  if (pathname === '/api/notes') return json(res, 200, notes)
  if (pathname.startsWith('/api/workshop')) {
    if (pathname.endsWith('/decision')) {
      decisionRequests++
      if (rejectNextDecision) {
        rejectNextDecision = false
        return json(res, 401, {})
      }
    }
    const input = req.method === 'GET' ? undefined : JSON.parse(await payload())
    return json(res, ...workshop.workshopRoute(pathname, req.method, notes, input))
  }
  return json(res, 404, {})
})

try {
  for (const note of notes) workshop.noteCreated(note)
  await setTimeout(1_000)
  workshop.workshopRoute('/api/workshop/scrums', 'POST', notes)
  await setTimeout(700)

  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  fixtureOrigin = 'http://127.0.0.1:' + fixture.address().port
  process.env.VITE_DEVHUB_OIDC_ISSUER = fixtureOrigin
  process.env.VITE_DEVHUB_API_ORIGIN = fixtureOrigin
  execFileSync('npm', ['run', 'build:private', '--', '--mode', 'development'], { stdio: 'inherit' })
  vite = await createVite({ server: { port: 0, strictPort: true, host: '127.0.0.1' } })
  await vite.listen()
  appOrigin = 'http://127.0.0.1:' + vite.httpServer.address().port

  browser = await webkit.launch()
  const context = await browser.newContext({ viewport: { width: 320, height: 650 }, isMobile: true, hasTouch: true, locale: 'ko-KR' })
  const protectedResponses = []
  const openPage = async () => {
    const tab = await context.newPage()
    tab.setDefaultTimeout(12_000)
    tab.on('response', response => {
      if (response.url() === appOrigin + '/api/admin-ui') protectedResponses.push(response)
    })
    return tab
  }
  let page = await openPage()
  const button = (name, target = page) => target.getByRole('button', { name, exact: true })
  const launch = async () => {
    await button('관리자 로그인').tap()
    try {
      await page.getByRole('heading', { name: '영원의 작업대' }).waitFor()
    } catch (error) {
      throw new Error('OIDC callback did not open the worktable: ' + await page.locator('main').innerText(), { cause: error })
    }
    assert.equal(page.url(), appOrigin + '/admin')
    assert.equal(authorization.has('prompt'), false)
  }

  await page.goto(appOrigin)
  assert.equal(await page.locator('link[rel="manifest"]').count(), 0)
  assert.equal(await page.getByText(notes[0].memo).count(), 0)
  const denied = await page.request.get(appOrigin + '/api/admin-ui')
  assert.equal(denied.status(), 401)
  assert.match(denied.headers()['cache-control'], /no-store/)

  const admin = await page.goto(appOrigin + '/admin')
  assert.match(admin.headers()['cache-control'], /no-store/)
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await (await page.request.get(appOrigin + manifestUrl)).json()
  assert.equal(manifest.start_url, '/admin')
  assert.equal(manifest.display, 'standalone')
  assert.ok('/auth/callback'.startsWith(manifest.scope))
  assert.equal(await page.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute('content'), 'yes')
  const icon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  for (const [path, size] of [[icon, 180], ...manifest.icons.map(icon => [icon.src, Number(icon.sizes.split('x')[0])])]) {
    const response = await page.request.get(appOrigin + path)
    assert.match(response.headers()['content-type'], /image\/png/)
    const png = await response.body()
    assert.equal(png.readUInt32BE(16), size)
    assert.equal(png.readUInt32BE(20), size)
  }
  const deniedMessage = () => page.getByText('이 Google 계정에는 관리자 권한이 없습니다.', { exact: true })
  await button('관리자 로그인').tap()
  await deniedMessage().waitFor()
  assert.equal(authorization.has('prompt'), false)
  assert.equal(page.url(), appOrigin + '/admin')
  assert.equal(protectedResponses.at(-1)?.status(), 403)
  assert.match(protectedResponses.at(-1).headers()['content-type'], /text\/plain/)
  assert.equal(await page.getByRole('heading', { name: '영원의 작업대' }).count(), 0)

  await button('로그아웃').tap()
  await page.getByText('DevHub에서 로그아웃했습니다.', { exact: true }).waitFor()
  assert.equal(await deniedMessage().count(), 0)
  assert.equal((await context.cookies(fixtureOrigin)).find(cookie => cookie.name === 'fixture-account')?.value, 'member')
  const requestsAfterLogout = silentRequests.length
  await page.reload()
  await button('관리자 로그인').waitFor()
  assert.equal(silentRequests.length, requestsAfterLogout)
  await button('관리자 로그인').tap()
  await deniedMessage().waitFor()
  await page.getByRole('link', { name: '공개 작업실로 돌아가기' }).tap()
  await page.getByRole('heading', { name: '영원의 작업실' }).waitFor()
  assert.equal(page.url(), appOrigin + '/')

  await page.close()
  page = await openPage()
  await page.clock.install()
  await page.goto(appOrigin + manifest.start_url)
  await button('관리자 로그인').waitFor()
  assert.equal(await deniedMessage().count(), 0)
  await button('관리자 로그인').tap()
  await deniedMessage().waitFor()
  await button('다른 Google 계정으로 로그인').tap()
  await page.getByText('합성 계정 선택', { exact: true }).waitFor()
  assert.equal(authorization.get('prompt'), 'select_account')
  await page.getByRole('link', { name: '합성 관리자' }).tap()
  await page.getByRole('heading', { name: '영원의 작업대' }).waitFor()
  assert.equal(page.url(), appOrigin + '/admin')
  assert.equal(protectedResponses.at(-1)?.status(), 200)
  assert.match(protectedResponses.at(-1).headers()['cache-control'], /no-store/)
  assert.equal(await page.evaluate(() => innerWidth), 320)
  const dialog = page.getByRole('dialog')
  const pending = page.getByRole('button', { name: /결정 대기 안건 2건/ })
  await pending.tap()
  const agenda = memo => dialog.locator('.agenda-item').filter({ has: page.getByRole('heading', { name: memo }) })
  const proceed = agenda(notes[0].memo)
  const hold = agenda(notes[1].memo)
  for (const opinion of Object.values(scrumProposal)) {
    const speech = proceed.getByText(opinion, { exact: true })
    await speech.scrollIntoViewIfNeeded()
    assert.equal(await speech.isVisible(), true)
  }
  assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true)
  await button('보류', hold).tap()
  const reason = '좁은 화면에서 비교 기준을 먼저 확인'
  await hold.getByLabel('보류할 이유').fill(reason)
  await button('보류 저장', hold).tap()
  await hold.getByText(reason, { exact: true }).waitFor()
  assert.equal(tasks.length, 0)
  await dialog.getByText('결정 대기 1건', { exact: true }).waitFor()
  await button('작업 시작', proceed).tap()
  const instruction = '모바일에서 버튼 간격을 확인해 줘.'
  await proceed.getByLabel('Hermes에게 보낼 작업 지시').fill(instruction)
  await button('Hermes 작업 시작', proceed).tap()
  await dialog.getByRole('region', { name: '선택한 대화' }).getByText(instruction, { exact: true }).waitFor()
  assert.equal(tasks.length, 1)
  await button('스크럼으로 돌아가기').tap()
  await agenda(notes[1].memo).getByText(reason, { exact: true }).waitFor()

  const silentBeforeReload = silentRequests.length
  await page.reload()
  await page.getByRole('heading', { name: '영원의 작업대' }).waitFor()
  await agenda(notes[0].memo).getByText(instruction, { exact: true }).waitFor()
  await agenda(notes[1].memo).getByText(reason, { exact: true }).waitFor()
  assert.equal(silentRequests.length, silentBeforeReload + 1)
  assert.equal(silentRequests.at(-1).hasMatchingHint, false)

  const newTab = await context.newPage()
  await newTab.goto(appOrigin + '/admin')
  await newTab.getByRole('heading', { name: '영원의 작업대' }).waitFor()
  assert.equal(silentRequests.length, silentBeforeReload + 2)
  await newTab.close()

  const relaunched = await browser.newContext({ storageState: await context.storageState(), viewport: { width: 320, height: 650 }, isMobile: true, hasTouch: true })
  const relaunchedPage = await relaunched.newPage()
  await relaunchedPage.goto(appOrigin + manifest.start_url)
  await relaunchedPage.getByRole('heading', { name: '영원의 작업대' }).waitFor()
  assert.equal(silentRequests.length, silentBeforeReload + 3)
  await relaunched.close()

  const initialPosition = await dialog.evaluate(element => {
    element.scrollTop = Math.round(element.scrollHeight / 3)
    return element.scrollTop
  })
  assert.ok(initialPosition > 0)
  const beforeRenewals = silentRequests.length
  const waitForRenewedAccess = previousToken => page.waitForResponse(response => {
    const request = response.request()
    const token = issuedTokens.get(request.headers().authorization)
    return response.url() === fixtureOrigin + '/api/tasks' && response.status() === 200 && token?.number > previousToken
  })
  const silentRenewed = waitForRenewedAccess(tokenNumber)
  // Simulate WebKit foregrounding a page after clock time elapsed while its timers were paused.
  await page.clock.setSystemTime(await page.evaluate(() => Date.now() + 275_000))
  await page.evaluate(() => {
    window.sessionDocument = true
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await silentRenewed
  assert.equal(silentRequests.length, beforeRenewals + 1)
  assert.equal(silentRequests.at(-1).hasMatchingHint, true)
  assert.equal(await page.evaluate(() => window.sessionDocument), true)
  assert.equal(await dialog.evaluate(element => element.scrollTop), initialPosition)

  const isAuthorization = url => url.origin === fixtureOrigin && url.pathname === '/authorize'
  const expireWithBlockedFrame = async () => {
    await context.route(isAuthorization, async route => {
      if (route.request().frame().parentFrame()) {
        assert.equal(new URL(route.request().url()).searchParams.get('prompt'), 'none')
        await route.fulfill({ status: 200, headers: { 'X-Frame-Options': 'DENY' }, body: 'Frame unavailable' })
      } else await route.continue()
    })
    try {
      const missedFrame = page.waitForResponse(response => isAuthorization(new URL(response.url())) && response.headers()['x-frame-options'] === 'DENY')
      await page.clock.fastForward(305_000)
      await missedFrame
      await page.clock.fastForward(7_000)
    } finally {
      await context.unroute(isAuthorization)
    }
  }
  const renewedThroughRedirect = page.waitForResponse(response => response.url() === appOrigin + '/api/admin-ui' && response.status() === 200)
  await expireWithBlockedFrame()
  await renewedThroughRedirect
  await agenda(notes[1].memo).getByText(reason, { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.sessionDocument), undefined)
  assert.ok(Math.abs(await dialog.evaluate(element => element.scrollTop) - initialPosition) <= 2)
  assert.equal(silentRequests.length, beforeRenewals + 2)
  assert.equal(silentRequests.at(-1).hasMatchingHint, true)

  assert.deepEqual(await page.evaluate(async () => ({
    controllers: (await navigator.serviceWorker.getRegistrations()).length, caches: await caches.keys(),
    persistedToken: [localStorage, sessionStorage].some(storage => Object.values(storage).some(value => value.includes('synthetic-pwa-'))),
  })), { controllers: 0, caches: [], persistedToken: false })
  await button('스크럼 닫기').tap()
  await button('로그아웃').tap()
  await page.getByText('DevHub에서 로그아웃했습니다.', { exact: true }).waitFor()
  assert.equal(await page.getByRole('heading', { name: '영원의 작업대' }).count(), 0)
  assert.equal((await context.cookies(fixtureOrigin)).find(cookie => cookie.name === 'fixture-account')?.value, 'owner')

  const afterLogout = await context.newPage()
  await afterLogout.goto(appOrigin + '/admin')
  await button('관리자 로그인', afterLogout).waitFor()
  assert.equal(await afterLogout.getByRole('heading', { name: '영원의 작업대' }).count(), 0)
  assert.equal(silentRequests.length, beforeRenewals + 2)
  await afterLogout.close()
  await launch()
  await page.getByText('스크럼과 참여자', { exact: true }).tap()
  await button('스크럼 열기').tap()
  await agenda(notes[1].memo).getByText(reason, { exact: true }).waitFor()
  const changeRequests = decisionRequests
  rejectNextDecision = true
  await button('보류', agenda(notes[1].memo)).tap()
  await agenda(notes[1].memo).getByLabel('보류할 이유').fill('합성 실패 요청')
  const renewedAfter401 = waitForRenewedAccess(tokenNumber)
  await button('보류 저장', agenda(notes[1].memo)).tap()
  await agenda(notes[1].memo).getByText('로그인 세션을 확인 중입니다. 잠시 후 다시 시도해 주세요.', { exact: true }).waitFor()
  await renewedAfter401
  assert.equal(decisionRequests, changeRequests + 1)
  assert.equal(silentRequests.length, beforeRenewals + 3)

  silentSessionEnded = true
  await page.clock.fastForward(305_000)
  await page.getByText('DevHub 세션을 이어갈 수 없습니다. 관리자 계정으로 다시 로그인해 주세요.', { exact: true }).waitFor()
  assert.equal(silentRequests.length, beforeRenewals + 4)
  assert.equal(await dialog.count(), 0)
  assert.equal(page.url(), appOrigin + '/admin')

  silentSessionEnded = false
  await launch()
  await agenda(notes[1].memo).getByText(reason, { exact: true }).waitFor()
  forbiddenTokenNumber = tokenNumber + 1
  await page.clock.fastForward(305_000)
  await deniedMessage().waitFor()
  assert.equal(silentRequests.length, beforeRenewals + 5)
  assert.equal(await page.getByRole('heading', { name: '영원의 작업대' }).count(), 0)

  await button('로그아웃').tap()
  forbiddenTokenNumber = Infinity
  await launch()
  differentSilentSubject = true
  const beforeMismatch = protectedResponses.length
  await expireWithBlockedFrame()
  await page.getByText('DevHub 세션을 이어갈 수 없습니다. 관리자 계정으로 다시 로그인해 주세요.', { exact: true }).waitFor()
  assert.equal(silentRequests.length, beforeRenewals + 6)
  assert.equal(protectedResponses.length, beforeMismatch)
  assert.equal(await dialog.count(), 0)
  console.log('PASS: mobile WebKit OIDC+PKCE, logout and account choice, silent renewal and redirect resume, Scrum scroll position, no write replay, expired SSO, administrator denial and subject mismatch')
} finally {
  await browser?.close()
  await vite?.close()
  if (fixture.listening) { fixture.closeAllConnections(); await new Promise(done => fixture.close(done)) }
}
