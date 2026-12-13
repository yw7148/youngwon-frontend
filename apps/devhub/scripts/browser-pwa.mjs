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

const accessToken = 'synthetic-pwa-owner'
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
    const callback = new URL(authorization.get('redirect_uri'))
    callback.searchParams.set('state', authorization.get('state'))
    callback.searchParams.set('code', 'fixture-code')
    const link = callback.href.replaceAll('&', '&amp;')
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(
      `<!doctype html><meta name="viewport" content="width=device-width"><a style="display:block;padding:16px" href="${link}">합성 계정 승인</a>`,
    )
  }
  if (pathname === '/token') {
    const form = new URLSearchParams(await payload())
    const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
    if (form.get('code') !== 'fixture-code' || challenge !== authorization?.get('code_challenge')) return json(res, 400, {})
    const claims = { sub: 'synthetic-owner', nonce: authorization.get('nonce') ?? undefined }
    return json(res, 200, { access_token: accessToken, token_type: 'Bearer', expires_in: 3600,
      id_token: [jwtPart({ alg: 'none' }), jwtPart(claims), ''].join('.') })
  }
  if (pathname === '/api/public/notes') return json(res, 200, [])
  if (req.headers.authorization !== 'Bearer ' + accessToken) return json(res, 401, {})
  if (pathname === '/api/tasks') return json(res, 200, tasks)
  if (pathname === '/api/notes') return json(res, 200, notes)
  if (pathname.startsWith('/api/workshop')) {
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
  const page = await browser.newPage({ viewport: { width: 320, height: 650 }, isMobile: true, hasTouch: true, locale: 'ko-KR' })
  page.setDefaultTimeout(12_000)
  const protectedResponses = []
  page.on('response', response => {
    if (response.url() === appOrigin + '/api/admin-ui') protectedResponses.push(response)
  })
  const button = (name, target = page) => target.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const launch = async () => {
    await button('관리자 로그인').tap()
    await page.waitForURL(url => url.origin === fixtureOrigin && url.pathname === '/authorize')
    await page.getByRole('link', { name: '합성 계정 승인' }).tap()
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
  await launch()
  assert.equal(protectedResponses.at(-1)?.status(), 200)
  assert.match(protectedResponses.at(-1).headers()['cache-control'], /no-store/)
  assert.equal(await page.evaluate(() => innerWidth), 320)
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

  await page.reload()
  await launch()
  await page.getByText('스크럼과 참여자', { exact: true }).tap()
  await button('스크럼 열기').tap()
  await agenda(notes[0].memo).getByText(instruction, { exact: true }).waitFor()
  await agenda(notes[1].memo).getByText(reason, { exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(async () => ({
    controllers: (await navigator.serviceWorker.getRegistrations()).length, caches: await caches.keys(),
    persistedToken: [localStorage, sessionStorage].some(storage => Object.values(storage).some(value => value.includes('synthetic-pwa-owner'))),
  })), { controllers: 0, caches: [], persistedToken: false })
  console.log('PASS: iPhone-sized WebKit, PWA metadata and PNGs, OIDC+PKCE return, protected shell, opinions, defer/start and reload persistence')
} finally {
  await browser?.close()
  await vite?.close()
  if (fixture.listening) { fixture.closeAllConnections(); await new Promise(done => fixture.close(done)) }
}
