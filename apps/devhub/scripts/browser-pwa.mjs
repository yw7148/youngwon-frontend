// iPhone-sized WebKit against loopback OIDC and Gateway fixtures only.
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { execFileSync, spawn } from 'node:child_process'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { stringify } from 'lossless-json'
import { webkit } from 'playwright'
import { createServer as createVite } from 'vite'
import { createWorkshopFixture, scrumProposal } from './workshop-fixture.mjs'

const accessTokens = { owner: 'synthetic-pwa-owner', member: 'synthetic-pwa-member' }
const issuedTokens = new Map()
const authorizations = new Map()
const authorizationCodes = new Map()
const authorizationRequests = []
const logoutRequests = []
let logoutResponse = 204
let portfolioTokenLifetime = 300
let interactiveAccount = 'member'
let tokenNumber = 0
let silentSessionEnded = false
let differentSilentSubject = false
let rejectNextDecision = false
let decisionRequests = 0
let forbiddenTokenNumber = Infinity
const silentRequests = []
const notes = ['합성 모바일 진행 안건', '합성 모바일 보류 안건'].map((memo, index) => ({
  id: BigInt(index + 1), memo, title: '', category: null, categorySource: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
}))
const tasks = []
const workshop = createWorkshopFixture((_, text) => {
  const task = { id: 1, state: 'running', title: '', category: null, categorySource: null, created: null, messages: [{ task: 1, role: 'user', content: text }] }
  tasks.push(task)
  return task
})

let appOrigin, fixtureOrigin, portfolioOrigin, authorization, vite, browser, portfolio
const json = (res, status, payload) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(stringify(payload))
const jwtPart = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const signingKey = generateKeyPairSync('rsa', { modulusLength: 2048 })
const keyId = 'synthetic-auth-key'
const jwt = claims => {
  const data = jwtPart({ alg: 'RS256', kid: keyId }) + '.' + jwtPart(claims)
  return data + '.' + sign('RSA-SHA256', Buffer.from(data), signingKey.privateKey).toString('base64url')
}
const fixture = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, fixtureOrigin)
  const ssoAccount = req.headers.cookie?.match(/(?:^|; )fixture-account=(owner|member)(?:;|$)/)?.[1]
  res.setHeader('Cache-Control', 'no-store')
  if (pathname === '/session/logout') {
    if (!req.headers.origin || ![appOrigin, portfolioOrigin].includes(req.headers.origin)) return res.writeHead(403).end()
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Methods', 'POST')
    res.setHeader('Access-Control-Allow-Headers', 'X-Auth-Session')
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
    if (req.method !== 'POST' || req.headers['x-auth-session'] !== 'logout') return res.writeHead(403).end()
    logoutRequests.push({ origin: req.headers.origin, ssoAccount })
    if (logoutResponse === 204) {
      authorizationCodes.clear()
      res.setHeader('Set-Cookie', 'fixture-account=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax')
    }
    return res.writeHead(logoutResponse).end()
  }
  res.setHeader('Access-Control-Allow-Origin', appOrigin ?? '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
  if (req.method === 'OPTIONS') return res.writeHead(204).end()
  const payload = async () => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    return Buffer.concat(chunks).toString()
  }
  if (pathname === '/.well-known/openid-configuration') return json(res, 200, {
    issuer: fixtureOrigin, authorization_endpoint: fixtureOrigin + '/authorize', token_endpoint: fixtureOrigin + '/token',
  })
  if (pathname === '/oauth2/jwks') return json(res, 200, {
    keys: [{ ...signingKey.publicKey.export({ format: 'jwk' }), kid: keyId, alg: 'RS256', use: 'sig' }],
  })
  if (pathname === '/authorize' || pathname === '/oauth2/authorize') {
    const client = searchParams.get('client_id')
    const callback = {
      'devhub-web': appOrigin + '/auth/callback',
      'portfolio-user': portfolioOrigin + '/account/auth/callback',
      'portfolio-admin': portfolioOrigin + '/admin/auth/callback',
    }[client]
    const state = searchParams.get('state')
    if (!callback || searchParams.get('redirect_uri') !== callback || searchParams.get('code_challenge_method') !== 'S256' ||
      !state || !searchParams.get('nonce') || !searchParams.get('code_challenge')) return json(res, 400, {})
    authorizations.set(state, searchParams)
    authorizationRequests.push(searchParams)
    if (client === 'devhub-web') authorization = searchParams
    const select = account => '/select?' + new URLSearchParams({ state, account })
    if (searchParams.get('prompt') === 'none') {
      const hint = searchParams.get('id_token_hint')
      const subject = hint && JSON.parse(Buffer.from(hint.split('.')[1], 'base64url')).sub
      if (client === 'devhub-web') silentRequests.push({ hasMatchingHint: subject === 'synthetic-' + ssoAccount })
      if (silentSessionEnded || !ssoAccount || (hint && subject !== 'synthetic-' + ssoAccount)) {
        const failure = new URL(callback)
        failure.searchParams.set('state', state)
        failure.searchParams.set('error', 'login_required')
        authorizations.delete(state)
        return res.writeHead(302, { Location: failure.href }).end()
      }
      return res.writeHead(302, { Location: select(ssoAccount) }).end()
    }
    if (searchParams.get('prompt') !== 'select_account') {
      return res.writeHead(302, { Location: select(ssoAccount ?? interactiveAccount) }).end()
    }
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(
      '<!doctype html><meta name="viewport" content="width=device-width">' +
      `<p>합성 계정 선택</p><a href="${select('owner')}">합성 관리자</a> <a href="${select('member')}">합성 일반 계정</a> <a href="${select('cancel')}">취소</a>`,
    )
  }
  if (pathname === '/select') {
    const account = searchParams.get('account')
    const state = searchParams.get('state')
    const request = authorizations.get(state)
    if (!request) return json(res, 400, {})
    authorizations.delete(state)
    const callback = new URL(request.get('redirect_uri'))
    callback.searchParams.set('state', state)
    if (account === 'cancel' || (account === 'member' && request.get('client_id') === 'portfolio-admin')) {
      callback.searchParams.set('error', 'access_denied')
    } else if (Object.hasOwn(accessTokens, account)) {
      const code = randomUUID()
      authorizationCodes.set(code, { account, request })
      callback.searchParams.set('code', code)
    } else return json(res, 400, {})
    if (request.get('prompt') !== 'none' && account !== 'cancel') {
      if (request.get('prompt') === 'select_account') {
        for (const [code, value] of authorizationCodes) {
          if (value.request !== request) authorizationCodes.delete(code)
        }
      }
      res.setHeader('Set-Cookie', `fixture-account=${account}; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax`)
    }
    return res.writeHead(302, { Location: callback.href }).end()
  }
  if (pathname === '/token' || pathname === '/oauth2/token') {
    const form = new URLSearchParams(await payload())
    const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
    const code = form.get('code')
    const pending = authorizationCodes.get(code)
    if (!pending) return json(res, 400, {})
    authorizationCodes.delete(code)
    const { account, request } = pending
    const client = request.get('client_id')
    if (challenge !== request.get('code_challenge') || form.get('redirect_uri') !== request.get('redirect_uri')) return json(res, 400, {})
    const subject = differentSilentSubject && request.get('prompt') === 'none' ? 'different-owner' : account
    const issuedAt = Math.floor(Date.now() / 1000)
    const claims = { iss: fixtureOrigin, sub: 'synthetic-' + subject, iat: issuedAt, exp: issuedAt + 300 }
    const identity = jwt({ ...claims, aud: client, nonce: request.get('nonce'), email: account + '@example.test', email_verified: true })
    if (client !== 'devhub-web') {
      const basic = 'Basic ' + Buffer.from(client + ':fixture-client-secret').toString('base64')
      if (req.headers.authorization !== basic) return json(res, 401, {})
      const roles = client === 'portfolio-admin' ? ['ADMIN', 'USER'] : ['USER']
      return json(res, 200, { access_token: jwt({ ...claims, aud: 'portfolio-api', exp: issuedAt + portfolioTokenLifetime, roles }),
        token_type: 'Bearer', id_token: identity })
    }
    if (form.get('client_id') !== client || req.headers.authorization) return json(res, 401, {})
    const token = accessTokens[account] + '-' + ++tokenNumber
    issuedTokens.set('Bearer ' + token, { account, number: tokenNumber })
    return json(res, 200, { access_token: token, token_type: 'Bearer', expires_in: 300,
      id_token: identity })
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
    const interactive = page.waitForRequest(request => {
      const url = new URL(request.url())
      return url.origin === fixtureOrigin && url.pathname === '/authorize' && !url.searchParams.has('prompt')
    })
    await button('관리자 로그인').tap()
    await interactive
    try {
      await page.getByRole('heading', { name: '영원의 작업대' }).waitFor()
    } catch (error) {
      throw new Error('OIDC callback did not open the worktable: ' + await page.locator('main').innerText(), { cause: error })
    }
    assert.equal(page.url(), appOrigin + '/admin')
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

  logoutResponse = 503
  await button('공통 로그아웃').tap()
  const unconfirmed = () => page.getByText('DevHub에서 로그아웃했습니다. 중앙 로그아웃은 확인할 수 없습니다.', { exact: true })
  await unconfirmed().waitFor()
  assert.equal(await deniedMessage().count(), 0)
  assert.equal((await context.cookies(fixtureOrigin)).find(cookie => cookie.name === 'fixture-account')?.value, 'member')
  const requestsAfterLogout = silentRequests.length
  await page.reload()
  await unconfirmed().waitFor()
  assert.equal(silentRequests.length, requestsAfterLogout)
  logoutResponse = 204
  await button('공통 로그아웃 다시 시도').tap()
  await page.getByText('공통 로그아웃을 완료했습니다.', { exact: true }).waitFor()
  assert.equal((await context.cookies(fixtureOrigin)).some(cookie => cookie.name === 'fixture-account'), false)
  await button('관리자 로그인').tap()
  await deniedMessage().waitFor()
  await page.getByRole('link', { name: '공개 작업실로 돌아가기' }).tap()
  await page.getByRole('heading', { name: '영원의 작업실' }).waitFor()
  assert.equal(page.url(), appOrigin + '/')

  await page.close()
  page = await openPage()
  await page.clock.install()
  await page.goto(appOrigin + manifest.start_url)
  await deniedMessage().waitFor()
  assert.equal(authorization.get('prompt'), 'none')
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

  const renewedThroughRedirect = page.waitForResponse(response => response.url() === appOrigin + '/api/admin-ui' && response.status() === 200)
  await page.clock.fastForward(305_000)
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
  await button('공통 로그아웃').tap()
  await page.getByText('공통 로그아웃을 완료했습니다.', { exact: true }).waitFor()
  assert.equal(await page.getByRole('heading', { name: '영원의 작업대' }).count(), 0)
  assert.equal((await context.cookies(fixtureOrigin)).some(cookie => cookie.name === 'fixture-account'), false)

  const afterLogout = await context.newPage()
  await afterLogout.goto(appOrigin + '/admin')
  await button('관리자 로그인', afterLogout).and(afterLogout.locator(':enabled')).waitFor()
  assert.equal(await afterLogout.getByRole('heading', { name: '영원의 작업대' }).count(), 0)
  assert.equal(silentRequests.length, beforeRenewals + 3)
  await afterLogout.close()
  interactiveAccount = 'owner'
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
  await renewedAfter401
  await agenda(notes[1].memo).getByText(reason, { exact: true }).waitFor()
  assert.equal(decisionRequests, changeRequests + 1)
  assert.equal(silentRequests.length, beforeRenewals + 4)

  silentSessionEnded = true
  await page.clock.fastForward(305_000)
  await page.getByText('DevHub 세션을 이어갈 수 없습니다. 관리자 계정으로 다시 로그인해 주세요.', { exact: true }).waitFor()
  assert.equal(silentRequests.length, beforeRenewals + 5)
  assert.equal(await dialog.count(), 0)
  assert.equal(page.url(), appOrigin + '/admin')

  silentSessionEnded = false
  await launch()
  await agenda(notes[1].memo).getByText(reason, { exact: true }).waitFor()
  forbiddenTokenNumber = tokenNumber + 1
  await page.clock.fastForward(305_000)
  await deniedMessage().waitFor()
  assert.equal(silentRequests.length, beforeRenewals + 6)
  assert.equal(await page.getByRole('heading', { name: '영원의 작업대' }).count(), 0)

  await button('공통 로그아웃').tap()
  await page.getByText('공통 로그아웃을 완료했습니다.', { exact: true }).waitFor()
  forbiddenTokenNumber = Infinity
  await launch()
  differentSilentSubject = true
  const beforeMismatch = protectedResponses.length
  await page.clock.fastForward(305_000)
  await page.getByText('DevHub 세션을 이어갈 수 없습니다. 관리자 계정으로 다시 로그인해 주세요.', { exact: true }).waitFor()
  assert.equal(silentRequests.length, beforeRenewals + 7)
  assert.equal(protectedResponses.length, beforeMismatch)
  assert.equal(await dialog.count(), 0)
  console.log('PASS: mobile WebKit OIDC+PKCE, logout and account choice, silent renewal and redirect resume, Scrum scroll position, no write replay, expired SSO, administrator denial and subject mismatch')

  differentSilentSubject = false
  const portReservation = createServer()
  portReservation.listen(0, '127.0.0.1')
  await once(portReservation, 'listening')
  const portfolioPort = portReservation.address().port
  portfolioOrigin = 'http://127.0.0.1:' + portfolioPort
  await new Promise(resolve => portReservation.close(resolve))
  portfolio = spawn(process.execPath, [
    fileURLToPath(new URL('../../../node_modules/next/dist/bin/next', import.meta.url)),
    'start', '--hostname', '127.0.0.1', '--port', String(portfolioPort),
  ], {
    cwd: fileURLToPath(new URL('../../portfolio/', import.meta.url)),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      AUTH_ISSUER_URI: fixtureOrigin,
      AUTH_API_AUDIENCE: 'portfolio-api',
      AUTH_CLIENT_ID: 'portfolio-admin',
      AUTH_USER_CLIENT_ID: 'portfolio-user',
      AUTH_CLIENT_SECRET: 'fixture-client-secret',
      AUTH_USER_CLIENT_SECRET: 'fixture-client-secret',
      PORTFOLIO_ADMIN_ORIGIN: portfolioOrigin,
      PORTFOLIO_USER_ORIGIN: portfolioOrigin,
      PORTFOLIO_ADMIN_SESSION_SECRET: 'aa'.repeat(32),
      PORTFOLIO_USER_SESSION_SECRET: 'bb'.repeat(32),
    },
    stdio: 'inherit',
  })
  const health = await Promise.race([
    once(portfolio, 'exit').then(([status]) => { throw new Error('Portfolio stopped before it was ready: ' + status) }),
    (async () => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const response = await fetch(portfolioOrigin + '/ko').catch(() => undefined)
        if (response?.ok) return response
        await setTimeout(50)
      }
    })(),
  ])
  assert.ok(health, 'Portfolio must be built before running the PWA tests')
  await health.body.cancel()

  const platform = await browser.newContext({ viewport: { width: 320, height: 650 }, isMobile: true, hasTouch: true })
  const account = await platform.newPage()
  const adminPage = await platform.newPage()
  const workroom = await platform.newPage()
  const memberEmail = 'member@example.test'
  const ownerEmail = 'owner@example.test'
  const ownerSubject = '관리자 계정 synthetic-owner으로 로그인했습니다.'
  const go = (target, path) => target.goto(portfolioOrigin + path, { waitUntil: 'domcontentloaded' })
  const switchTo = async (target, link) => {
    await button('다른 Google 계정으로 로그인', target).tap()
    await target.getByRole('link', { name: link, exact: true }).tap()
  }
  const accountCookies = async () => (await platform.cookies()).filter(cookie => /^portfolio-(admin|user)-session$/.test(cookie.name))
  const portfolioLogout = async (target, label, response, expectation) => {
    logoutResponse = response
    await button(label, target).tap()
    await target.getByText(expectation, { exact: true }).waitFor({ timeout: 12_000 })
    assert.deepEqual(await accountCookies(), [])
    assert.equal(logoutRequests.at(-1)?.origin, portfolioOrigin)
  }

  await go(account, '/ko')
  assert.equal(authorizationRequests.some(request => request.get('client_id').startsWith('portfolio-')), false)
  await account.locator('.dock-more > summary').tap()
  assert.equal(await account.getByRole('navigation', { name: '사이트 메뉴' }).getByRole('link', { name: 'Blog', exact: true }).getAttribute('href'), 'https://blog.youngwon.me/')
  await account.getByRole('link', { name: '내 계정', exact: true }).tap()
  await button('Google로 로그인', account).waitFor()
  assert.equal(authorizationRequests.at(-1).get('prompt'), 'none')
  assert.equal(authorizationRequests.at(-1).get('client_id'), 'portfolio-user')
  assert.equal(new URL(account.url()).search, '?error=required')
  interactiveAccount = 'member'
  await button('Google로 로그인', account).tap()
  await account.getByText(memberEmail, { exact: true }).waitFor()
  await go(adminPage, '/admin')
  await adminPage.getByText('이 Google 계정에는 관리자 권한이 없습니다.', { exact: true }).waitFor()
  const callsBeforeMemberWorkroom = authorizationRequests.length
  await workroom.goto(appOrigin + '/admin')
  await workroom.getByText('이 Google 계정에는 관리자 권한이 없습니다.', { exact: true }).waitFor()
  assert.equal(authorizationRequests.length, callsBeforeMemberWorkroom + 1)
  assert.equal(authorizationRequests.at(-1).get('prompt'), 'none')

  await switchTo(account, '취소')
  await account.getByText('계정 전환을 완료하지 못했습니다.', { exact: true }).waitFor()
  assert.equal(await account.getByText(memberEmail, { exact: true }).count(), 0)
  await button('Google로 로그인', account).tap()
  await account.getByText(memberEmail, { exact: true }).waitFor()
  await switchTo(account, '합성 관리자')
  await account.getByText(ownerEmail, { exact: true }).waitFor()
  assert.equal(authorizationRequests.at(-1).get('prompt'), 'select_account')

  // Expire the admin credential at its actual cookie deadline, then restore once.
  portfolioTokenLifetime = 3
  await go(adminPage, '/admin')
  await adminPage.getByText(ownerSubject, { exact: true }).waitFor()
  const shortAdminCookie = (await accountCookies()).find(cookie => cookie.name === 'portfolio-admin-session')
  portfolioTokenLifetime = 300
  await setTimeout(Math.max(0, shortAdminCookie.expires * 1000 - Date.now()) + 100)
  const beforeAdminExpiry = authorizationRequests.length
  await adminPage.reload()
  await adminPage.getByText(ownerSubject, { exact: true }).waitFor()
  assert.equal(authorizationRequests.length, beforeAdminExpiry + 1)
  assert.equal(authorizationRequests.at(-1).get('prompt'), 'none')
  const beforeReload = authorizationRequests.length
  await account.reload()
  await account.getByText(ownerEmail, { exact: true }).waitFor()
  assert.equal(authorizationRequests.length, beforeReload)

  const adminTab = await platform.newPage()
  await go(adminTab, '/admin')
  await adminTab.getByText(ownerSubject, { exact: true }).waitFor()
  await adminTab.close()
  const state = await platform.storageState()
  const durable = state.cookies.find(cookie => cookie.name === 'fixture-account')
  assert.ok(durable.httpOnly && durable.expires > Date.now() / 1000, 'the fixture uses a persistent HttpOnly cookie')
  const relaunch = await webkit.launch()
  try {
    const reopened = await relaunch.newContext({
      storageState: { cookies: [durable], origins: [] }, viewport: { width: 320, height: 650 }, isMobile: true, hasTouch: true,
    })
    const reopenedAccount = await reopened.newPage()
    const reopenedAdmin = await reopened.newPage()
    // Start both clients together to exercise their independent PKCE transactions.
    await Promise.all([go(reopenedAccount, '/account'), go(reopenedAdmin, '/admin')])
    await reopenedAccount.getByText(ownerEmail, { exact: true }).waitFor()
    await reopenedAdmin.getByText(ownerSubject, { exact: true }).waitFor()
    const reopenedWorkroom = await reopened.newPage()
    await reopenedWorkroom.goto(appOrigin + '/admin')
    await reopenedWorkroom.getByRole('heading', { name: '영원의 작업대' }).waitFor()
  } finally {
    await relaunch.close()
  }

  const wrongOrigin = await platform.request.post(portfolioOrigin + '/account/auth/logout', {
    headers: { Origin: appOrigin, 'X-Portfolio-Logout': 'complete' },
  })
  assert.equal(wrongOrigin.status(), 403)
  assert.equal((await accountCookies()).length, 2)
  await portfolioLogout(adminPage, '공통 로그아웃', 200, '포트폴리오에서 로그아웃했습니다. 중앙 로그아웃은 확인할 수 없습니다.')
  assert.equal(logoutRequests.at(-1)?.ssoAccount, 'owner')
  const beforeRetry = authorizationRequests.length
  await go(account, '/account')
  await account.getByText('포트폴리오에서 로그아웃했습니다. 중앙 로그아웃은 확인할 수 없습니다.', { exact: true }).waitFor()
  assert.equal(authorizationRequests.length, beforeRetry)
  await portfolioLogout(account, '공통 로그아웃 다시 시도', 204, '공통 로그아웃을 완료했습니다.')
  assert.equal((await platform.cookies()).some(cookie => cookie.name === 'fixture-account'), false)
  await workroom.reload()
  await button('관리자 로그인', workroom).and(workroom.locator(':enabled')).waitFor()
  assert.equal(await workroom.getByRole('heading', { name: '영원의 작업대' }).count(), 0)

  interactiveAccount = 'owner'
  await button('관리자 로그인', workroom).tap()
  await workroom.getByRole('heading', { name: '영원의 작업대' }).waitFor()
  await go(account, '/account')
  await account.getByText(ownerEmail, { exact: true }).waitFor()
  await portfolioLogout(account, '공통 로그아웃', 204, '공통 로그아웃을 완료했습니다.')
  await go(adminPage, '/admin')
  await button('Google로 로그인', adminPage).waitFor()
  assert.equal(new URL(adminPage.url()).search, '?error=required')
  await button('Google로 로그인', adminPage).tap()
  await adminPage.getByText(ownerSubject, { exact: true }).waitFor()
  await portfolioLogout(adminPage, '공통 로그아웃', 204, '공통 로그아웃을 완료했습니다.')
  await go(account, '/account')
  await button('Google로 로그인', account).waitFor()
  assert.equal(new URL(account.url()).search, '?error=required')

  await switchTo(account, '합성 관리자')
  await account.getByText(ownerEmail, { exact: true }).waitFor()
  await go(adminPage, '/admin')
  await adminPage.getByText(ownerSubject, { exact: true }).waitFor()
  await switchTo(account, '합성 일반 계정')
  await account.getByText(memberEmail, { exact: true }).waitFor()
  assert.equal((await accountCookies()).some(cookie => cookie.name === 'portfolio-admin-session'), false)
  await go(adminPage, '/admin')
  await adminPage.getByText('이 Google 계정에는 관리자 권한이 없습니다.', { exact: true }).waitFor()
  await platform.close()
  console.log('PASS: mobile WebKit with three OIDC clients, Portfolio cookie expiry, concurrent app restore, central logout from all entry points, failed logout retry, account switch and anonymous Portfolio navigation')
} finally {
  if (portfolio && portfolio.exitCode === null) {
    portfolio.kill()
    await once(portfolio, 'exit')
  }
  await browser?.close()
  await vite?.close()
  if (fixture.listening) { fixture.closeAllConnections(); await new Promise(done => fixture.close(done)) }
}
