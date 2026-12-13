// Synthetic end-to-end flow. Never use a production origin or account.
import assert from 'node:assert/strict'
import { createInterviewFixture, firstAnswer, firstQuestion, interviewNotes, manualCriterion, secondQuestion } from './interview-fixture.mjs'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { parse, stringify, parseNumberAndBigInt } from 'lossless-json'
import { createServer as createVite } from 'vite'
import { execFileSync } from 'node:child_process'
import { colleagueNoteTitle, exerciseWorkshop } from './browser-workshop.mjs'
import { createWorkshopFixture, proposal, scrumProposal, syntheticWorkshopModel } from './workshop-fixture.mjs'

const owner = 'fixture-owner-key-only'.repeat(3)
const secret = 'SYNTHETIC_PRIVATE_ORIGINAL'
const legacyId = 9007199254740993n
const seed = [
  { id: legacyId, state: 'completed', created: '2026-12-10 10:00:00', messages: [
    { task: legacyId, role: 'user', content: '배포 테스트에서 이미지 경로 점검하기' },
    { task: legacyId, role: 'assistant', content: '합성 응답: CDN 경로와 캐시 정책이 일치합니다. ' + secret },
  ] },
  { id: 2n, state: 'completed', created: '2026-12-09 16:00:00', messages: [
    { task: 2n, role: 'user', content: '학습 이력 화면의 빈 상태 정리' },
    { task: 2n, role: 'assistant', content: '합성 응답: 별도 안내 문구로 정리했습니다.' },
  ] },
  { id: 1n, state: 'failed', created: '2026-12-08 09:00:00', messages: [
    { task: 1n, role: 'user', content: '로컬 데이터 이전 테스트' },
    { task: 1n, role: 'system', content: '합성 응답: 테스트 서버 응답 실패' },
  ] },
]
const initialMemo = '테스트 아이디어\n작업 결과를 짧은 기록으로 정리해 보기'
const directory = await mkdtemp(join(tmpdir(), 'devhub-browser-'))
const captures = process.env.DEVHUB_CAPTURE_DIR && resolve(process.env.DEVHUB_CAPTURE_DIR)
const requests = []
let api, backend, hermes, model, vite, browser
let taskStarts = 0
const date = () => new Date().toISOString()
function respond(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(stringify(data))
}
async function listen(server) {
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}
async function body(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return parse(Buffer.concat(chunks).toString(), null, parseNumberAndBigInt)
}

function runFixtureTask(task, message) {
  taskStarts++
  const tasks = memoryFixture.tasks
  let entry = tasks.find(item => item.id === task)
  if (!entry) { entry = { id: tasks.at(-1).id > legacyId ? tasks.at(-1).id + 1n : legacyId + 1n, state: 'running', created: date(), messages: [] }; tasks.push(entry) }
  entry.messages.push({ task: entry.id, role: 'user', content: message })
  entry.state = 'running'
  setTimeout(() => { entry.state = 'completed'; entry.messages.push({ task: entry.id, role: 'assistant', content: '합성 후속 결과 · ' + message }) }, 300)
  return entry
}
const workshop = createWorkshopFixture(runFixtureTask)

function memoryFixture(req, res) {
  return (async () => {
    const path = req.url, method = req.method
    const tasks = memoryFixture.tasks, notes = memoryFixture.notes
    if (path === '/api/public/notes') return respond(res, 200, [...tasks, ...notes].flatMap(item => item.publication ? [item.publication] : []))
    if (req.headers.authorization !== 'Bearer ' + owner) return respond(res, 401, {})
    if (path.startsWith('/api/workshop')) return respond(res, ...workshop.workshopRoute(path, method, notes, method === 'GET' ? undefined : await body(req)))
    if (path === '/api/summary') return respond(res, 200, { counts: Object.fromEntries(['running', 'failed', 'completed', 'interrupted'].map(state => [state, tasks.filter(task => task.state === state).length])), recent: tasks.map(({ id, state }) => ({ id, state })) })
    if (path === '/api/tasks' && method === 'GET') return respond(res, 200, tasks)
    if (path === '/api/tasks' && method === 'POST') {
      const { task, message } = await body(req)
      return respond(res, 202, { id: runFixtureTask(task, message).id })
    }
    if (path === '/api/notes' && method === 'GET') return respond(res, 200, notes)
    if (path === '/api/notes' && method === 'POST') {
      const { memo, colleagues } = await body(req)
      const entry = { id: BigInt(notes.length + 1), memo, createdAt: date(), updatedAt: date() }; notes.push(entry)
      if (colleagues) workshop.noteCreated(entry)
      return respond(res, 201, entry)
    }
    const match = path.match(/^\/api\/(notes|tasks)\/(\d+)(\/publication)?$/)
    if (match) {
      const list = match[1] === 'tasks' ? tasks : notes
      const entry = list.find(item => item.id === BigInt(match[2]))
      if (!entry) return respond(res, 404, {})
      if (match[3]) {
        if (method === 'DELETE') { delete entry.publication; return respond(res, 200, {}) }
        const { title, memo, link } = await body(req)
        entry.publication = { id: entry.publication?.id ?? randomUUID(), title, memo, link, publishedAt: entry.publication?.publishedAt ?? date() }
        return respond(res, 200, entry.publication)
      }
      if (method === 'DELETE') { if (entry.publication) return respond(res, 409, {}); list.splice(list.indexOf(entry), 1); return respond(res, 200, {}) }
      entry.memo = (await body(req)).memo; entry.updatedAt = date()
      return respond(res, 200, entry)
    }
    if (path.startsWith('/api/interviews/notes/')) return interviews.handle(req, res, body, respond)
    return respond(res, 404, {})
  })()
}
const interviews = createInterviewFixture()
memoryFixture.tasks = structuredClone(seed)
memoryFixture.notes = [{ id: 1n, memo: initialMemo }, ...interviewNotes]
  .map(item => ({ ...item, createdAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z' }))

async function actualBackend(path) {
  const { DatabaseSync } = await import('node:sqlite')
  const dbPath = join(directory, 'fixture.sqlite3')
  const db = new DatabaseSync(dbPath)
  db.exec('CREATE TABLE tasks (id INTEGER PRIMARY KEY, state TEXT NOT NULL, previous TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP); CREATE TABLE messages (id INTEGER PRIMARY KEY, task INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL);')
  const task = db.prepare('INSERT INTO tasks VALUES (?, ?, NULL, ?)')
  const message = db.prepare('INSERT INTO messages (task, role, content) VALUES (?, ?, ?)')
  for (const entry of seed) {
    task.run(entry.id, entry.state, entry.created)
    for (const item of entry.messages) message.run(item.task, item.role, item.content)
  }
  db.close()
  hermes = createServer(async (req, res) => {
    const { input } = await body(req)
    taskStarts++
    respond(res, 200, { status: 'completed', id: randomUUID(), output: [{ type: 'message', content: [{ type: 'output_text', text: '합성 후속 결과 · ' + input }] }] })
  })
  const hermesUrl = await listen(hermes)
  const replyToModel = syntheticWorkshopModel()
  model = createServer(async (req, res) => {
    assert.equal(req.url, '/v1/chat/completions')
    respond(res, ...replyToModel(await body(req)))
  })
  const modelUrl = await listen(model)
  const { startDevhub } = await import(pathToFileURL(resolve(path, 'dist/backend/src/app.js')).href)
  backend = await startDevhub({ OWNER_KEY: owner, API_SERVER_KEY: 'fixture-hermes-key'.repeat(3), DEVHUB_DB: dbPath,
    DEVHUB_PORT: '0', DEVHUB_OWNER_PORT: '0', DEVHUB_BIND_ADDRESS: '127.0.0.1', HERMES_URL: hermesUrl,
    WORKSHOP_MODEL_URL: modelUrl + '/v1/chat/completions', WORKSHOP_MODEL: 'synthetic', WORKSHOP_MODEL_KEY: 'fixture-model-key' })
  const privateRoute = port => 'http://127.0.0.1:' + port + '/api/workshop'
  assert.equal((await fetch(privateRoute(backend.ownerPort))).status, 401)
  assert.equal((await fetch(privateRoute(backend.publicPort), { headers: { Authorization: 'Bearer ' + owner } })).status, 404)
  const result = await fetch('http://127.0.0.1:' + backend.ownerPort + '/api/notes', {
    method: 'POST', headers: { Authorization: 'Bearer ' + owner, 'Content-Type': 'application/json' }, body: JSON.stringify({ memo: initialMemo }),
  })
  assert.equal(result.status, 201)
}

try {
  if (process.env.DEVHUB_BACKEND_DIR) await actualBackend(process.env.DEVHUB_BACKEND_DIR)
  api = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
    requests.push({ method: req.method, path: req.url, auth: req.headers.authorization ?? null })
    try {
      if (!backend) return await memoryFixture(req, res)
      const port = req.url === '/api/public/notes' ? backend.publicPort : backend.ownerPort
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const response = await fetch('http://127.0.0.1:' + port + req.url, {
        method: req.method, headers: { ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}), 'Content-Type': 'application/json' },
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      })
      res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(Buffer.from(await response.arrayBuffer()))
    } catch (error) { console.error(error); respond(res, 500, {}) }
  })
  process.env.VITE_DEVHUB_API_ORIGIN = await listen(api)
  // Explicitly disable external identity providers and use generated local fixture keys.
  process.env.VITE_DEVHUB_OIDC_ISSUER = ''
  execFileSync('npm', ['run', 'build:private', '--', '--mode', 'development'], { stdio: 'inherit', env: process.env })
  vite = await createVite({ server: { port: 0, strictPort: true, host: '127.0.0.1' } })
  await vite.listen()
  const origin = 'http://127.0.0.1:' + vite.httpServer.address().port
  browser = await chromium.launch(process.env.DEVHUB_CHROME ? { executablePath: process.env.DEVHUB_CHROME } : {})
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ko-KR' })
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  const capture = async (name, target = page) => { if (captures) { await mkdir(captures, { recursive: true }); await target.screenshot({ path: join(captures, name + '.png'), animations: 'disabled', fullPage: name === 'public-with-publication' }) } }
  const button = (name, target = page) => target.getByRole('button', { name, exact: true })
  async function signIn(target = page) {
    await target.goto(origin + '/admin')
    await target.getByLabel('관리자 키').fill(owner)
    await button('로그인', target).click()
    await target.getByRole('heading', { name: '영원의 작업대' }).waitFor()
    await target.locator('.work-paper--tasks').getByRole('button', { name: /배포 테스트에서 이미지 경로 점검하기/ }).waitFor()
  }
  async function assertPublic(title, expected) {
    const publicPage = await browser.newPage()
    const ownRequests = []
    publicPage.on('request', request => { if (request.url().startsWith(process.env.VITE_DEVHUB_API_ORIGIN)) ownRequests.push(request) })
    const publicResponse = publicPage.waitForEvent('requestfinished', { predicate: request => request.url().endsWith('/api/public/notes') })
    await publicPage.goto(origin)
    await publicPage.getByRole('button', { name: /사진은 그대로/ }).waitFor()
    const response = await (await publicResponse).response()
    assert.equal(response.status(), 200)
    const publicRecords = await response.json()
    assert.equal(publicRecords.some(note => note.title === title), expected)
    assert.ok(publicRecords.every(note => Object.keys(note).sort().join(',') === 'id,link,memo,publishedAt,title'))
    assert.ok(!JSON.stringify(publicRecords).includes(secret))
    if (expected) await publicPage.getByText(title, { exact: true }).waitFor()
    assert.equal(await publicPage.getByText(title, { exact: true }).count(), expected ? 1 : 0)
    assert.equal(await publicPage.getByText(secret, { exact: false }).count(), 0)
    assert.equal(await publicPage.getByText('배포 테스트에서 이미지 경로 점검하기', { exact: false }).count(), 0)
    assert.ok(ownRequests.length && ownRequests.every(req => new URL(req.url()).pathname === '/api/public/notes' && !req.headers().authorization), 'anonymous public page must only request public endpoint without credentials')
    if (expected && title === '합성 공개 기록') {
      await capture('public-with-publication', publicPage)
      await publicPage.getByRole('button', { name: /합성 공개 기록/ }).click()
      await capture('public-published-detail', publicPage)
      assert.ok(await publicPage.getByRole('link', { name: '공개 링크' }).isVisible())
    }
    await publicPage.close()
  }
  await signIn()
  await page.getByText('매일 20:30 · 한국 시간', { exact: true }).waitFor()
  await capture('desktop-worktable')
  if (!backend) {
    const interviewPath = '/api/interviews/notes/' + interviewNotes[0].id
    const openNote = async (index, target = page) => {
      await target.getByRole('button', { name: new RegExp(interviewNotes[index].memo) }).click()
    }
    const section = (target = page) => target.getByRole('region', { name: '제품 설계자', exact: true })
    const interviewButton = (label, target = page) => button(label, target.getByRole('dialog'))
    const close = target => interviewButton('작업 닫기', target).click()

    assert.equal((await fetch(process.env.VITE_DEVHUB_API_ORIGIN + interviewPath)).status, 401)
    const beforeOpen = requests.filter(request => request.path?.startsWith('/api/interviews/')).length
    await openNote(0)
    assert.equal(requests.filter(request => request.path?.startsWith('/api/interviews/')).length, beforeOpen)
    await interviewButton('제품 설계자와 다듬기').click()
    await interviewButton('첫 질문 받기').waitFor()
    assert.ok(!requests.some(request => request.method === 'POST' && request.path === interviewPath))
    await interviewButton('첫 질문 받기').click()
    await page.getByText(firstQuestion, { exact: true }).waitFor()
    assert.equal(await section().getByLabel('대상 사용자').inputValue(), '방문자')
    assert.ok(await section().getByText('AI 추정', { exact: true }).isVisible())

    await section().getByLabel('관찰 가능한 확인 기준').fill(manualCriterion)
    interviews.dropNextMutation('draft')
    await interviewButton('초안 수정 저장').click()
    await interviewButton('같은 요청 다시 시도').click()
    await section().getByText('직접 수정 · 유지', { exact: true }).waitFor()
    assert.equal(await section().getByLabel('관찰 가능한 확인 기준').inputValue(), manualCriterion)
    await section().getByLabel('질문에 답하기').fill(firstAnswer)
    await interviewButton('답변 보내기').click()
    await page.getByText(secondQuestion, { exact: true }).waitFor()
    assert.equal(await section().getByLabel('대상 사용자').inputValue(), '아이와 처음 방문한 보호자')
    assert.equal(await section().getByLabel('겪는 불편').inputValue(), '대출 가능한 그림책의 위치를 찾기 어렵다.')
    assert.equal(await section().getByLabel('관찰 가능한 확인 기준').inputValue(), manualCriterion)
    assert.ok(await section().getByText('내 답변 · “' + firstAnswer + '”', { exact: true }).first().isVisible())
    await capture('interview-mock-draft')

    await interviewButton('제품 약속 확정').click()
    await section().getByRole('heading', { name: '확정한 제품 약속' }).waitFor()
    await close(page)
    await page.reload()
    await signIn()
    await openNote(0)
    await interviewButton('제품 설계자와 다듬기').click()
    await section().getByRole('heading', { name: '확정한 제품 약속' }).waitFor()
    assert.ok(await section().getByText(manualCriterion, { exact: true }).isVisible())
    await capture('interview-mock-confirmed')
    await interviewButton('편집 다시 열기').click()
    await section().getByLabel('관찰 가능한 확인 기준').waitFor()
    assert.equal(await section().getByLabel('관찰 가능한 확인 기준').inputValue(), manualCriterion)
    await interviewButton('제품 약속 확정').click()
    await section().getByRole('heading', { name: '확정한 제품 약속' }).waitFor()
    await close(page)

    let resumeRead
    interviews.holdNextRead(interviewNotes[0].id, new Promise(resolve => { resumeRead = resolve }))
    await openNote(0)
    const startedRead = page.waitForRequest(request => request.url().endsWith(interviewPath) && request.method() === 'GET')
    await interviewButton('제품 설계자와 다듬기').click()
    await startedRead
    await close(page)
    await openNote(1)
    await interviewButton('제품 설계자와 다듬기').click()
    await interviewButton('첫 질문 받기').waitFor()
    resumeRead()
    assert.equal(await section().getByText(manualCriterion, { exact: false }).count(), 0)

    interviews.setModelConfigured(false)
    await interviewButton('첫 질문 받기').click()
    await section().getByRole('alert').getByText('제품 설계자용 Hermes 연결을 설정해야 합니다.').waitFor()
    interviews.setModelConfigured(true)
    interviews.failNextTurn()
    await interviewButton('첫 질문 받기').click()
    await interviewButton('마지막 단계 다시 시도').click()
    await section().getByText('누가 전시실에서 설명을 찾나요?', { exact: true }).waitFor()
    assert.equal(await section().getByText(firstQuestion, { exact: true }).count(), 0)
    await close(page)

    const anonymous = await browser.newPage()
    await anonymous.goto(origin + '/admin')
    assert.equal(await anonymous.getByRole('heading', { name: '제품 설계자' }).count(), 0)
    assert.equal((await anonymous.request.get(origin + '/api/admin-ui')).status(), 401)
    await anonymous.goto(origin + '/user-promise')
    assert.equal(await anonymous.locator('a[href="/user-promise"]').count(), 0)
    assert.equal(await anonymous.getByRole('button', { name: '제품 설계자와 다듬기' }).count(), 0)
    assert.equal(await anonymous.getByText(manualCriterion, { exact: true }).count(), 0)
    await anonymous.close()

    const interviewMobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    await signIn(interviewMobile)
    await openNote(0, interviewMobile)
    await interviewButton('제품 설계자와 다듬기', interviewMobile).tap()
    await section(interviewMobile).getByRole('heading', { name: '확정한 제품 약속' }).waitFor()
    const dialog = interviewMobile.getByRole('dialog')
    assert.ok(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth))
    await section(interviewMobile).scrollIntoViewIfNeeded()
    if (captures) await interviewMobile.waitForTimeout(300)
    await capture('interview-mock-mobile', interviewMobile)
    await interviewMobile.close()

    assert.ok(requests.some(request => request.path === interviewPath && request.method === 'POST'))
    console.log('PASS: synthetic product designer interview, grounded draft update, locked edit, idempotent retry, confirm/reopen, distinct notes, late response, administrator boundary and mobile')
  }
  const work = page.getByRole('button', { name: /배포 테스트에서 이미지 경로 점검하기/ })
  await work.focus(); await page.keyboard.press('Enter')
  await page.getByRole('dialog').waitFor()
  assert.ok(await page.getByText(secret, { exact: false }).last().isVisible())
  await capture('desktop-conversation')
  await page.getByLabel('이어서 쓰기').fill('후속 테스트 확인')
  await button('보내기').click()
  await page.getByRole('dialog').getByText('합성 후속 결과 · 후속 테스트 확인', { exact: true }).waitFor()
  await button('공개 메모 작성').click()
  assert.equal(await page.getByLabel('공개 제목').inputValue(), '')
  assert.equal(await page.getByLabel('공개 메모', { exact: true }).inputValue(), '')
  await page.getByLabel('공개 제목').fill('합성 공개 기록')
  await page.getByLabel('공개 메모', { exact: true }).fill('공개용으로 별도로 작성한 테스트 기록')
  await page.getByLabel('공개 링크 (선택)').fill('https://example.com/notes')
  await button('공개 미리보기').click()
  await page.getByLabel('공개 미리보기').waitFor()
  assert.equal(await page.getByText('공개 홈에 나타날 내용').evaluate(el => el === document.activeElement), true)
  await capture('desktop-publish-preview')
  await assertPublic('합성 공개 기록', false)
  await button('공개 홈에 게시').click()
  await button('공개 메모 수정').waitFor()
  await assertPublic('합성 공개 기록', true)
  await button('공개 메모 수정').click()
  await page.getByLabel('공개 제목').fill('합성 공개 기록 수정')
  await button('공개 미리보기').click()
  await button('수정 내용 게시').click()
  await button('공개 메모 수정').waitFor()
  await assertPublic('합성 공개 기록 수정', true)
  await button('게시 취소').click()
  await button('게시 취소 확인').click()
  await button('공개 메모 작성').waitFor()
  await assertPublic('합성 공개 기록 수정', false)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await work.evaluate(el => el === document.activeElement), true)
  await page.getByLabel('떠오른 생각').fill('합성 개인 아이디어\n다시 읽을 테스트 메모')
  await page.getByRole('radio', { name: '나만 기록' }).check()
  await button('붙여 두기').click()
  await page.getByRole('button', { name: /합성 개인 아이디어/ }).waitFor()
  // Refresh loses volatile login, then re-authenticate; server-stored work survives.
  await page.reload()
  await page.getByLabel('관리자 키').waitFor()
  await signIn()
  await page.getByLabel('작업과 메모 검색').fill('합성 개인 아이디어')
  await page.getByRole('button', { name: /합성 개인 아이디어/ }).click()
  await page.getByRole('dialog').waitFor()
  await page.getByLabel('메모', { exact: true }).fill('합성 개인 아이디어 수정')
  await button('메모 저장').click()
  await page.getByText('메모를 저장했습니다.', { exact: true }).waitFor()
  await button('공개 메모 작성').click()
  await page.getByLabel('공개 제목').fill('합성 공개 아이디어')
  await page.getByLabel('공개 메모', { exact: true }).fill('별도의 공개 메모')
  await button('공개 미리보기').click()
  await button('공개 홈에 게시').click()
  await button('공개 메모 수정').waitFor()
  await assertPublic('합성 공개 아이디어', true)
  await button('게시 취소').click(); await button('게시 취소 확인').click()
  await button('공개 메모 작성').waitFor()
  await button('삭제').click(); await button('삭제 확인').click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.getByText('일치하는 작업이나 메모가 없습니다.').waitFor()
  await button('새 작업').click()
  await page.getByLabel('하고 싶은 작업').fill('합성 신규 작업')
  await button('보내기').click()
  await page.getByRole('dialog').getByText('합성 후속 결과 · 합성 신규 작업', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.ok(await button('새 작업').evaluate(element => new Promise(done => requestAnimationFrame(() => done(element === document.activeElement)))))
  const workshopPage = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ko-KR' })
  workshopPage.on('pageerror', error => pageErrors.push(error.message))
  await signIn(workshopPage)
  await exerciseWorkshop({
    page: workshopPage, capture: name => capture(name, workshopPage), legacyId,
    taskStarts: () => taskStarts, signIn: () => signIn(workshopPage),
  })
  await workshopPage.close()
  await assertPublic(colleagueNoteTitle, false)
  await button('로그아웃').click()
  await page.getByLabel('관리자 키').waitFor()
  assert.equal(await page.getByText(secret, { exact: false }).count(), 0)
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'ko-KR' })
  mobile.on('pageerror', error => pageErrors.push(error.message))
  await signIn(mobile)
  await capture('mobile-worktable', mobile)
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await mobile.locator('.work-paper--tasks').getByRole('button', { name: /배포 테스트에서 이미지 경로 점검하기/ }).tap()
  await mobile.getByRole('dialog').waitFor()
  await mobile.waitForTimeout(250)
  await capture('mobile-conversation', mobile)
  await button('작업 닫기', mobile).tap()
  await mobile.getByRole('list', { name: '메모에 남긴 최근 의견' }).getByRole('button', { name: /발명가.*합성 실패 후 다시 준비/ }).tap()
  await mobile.getByRole('dialog').getByText(proposal.inventor, { exact: true }).waitFor()
  await button('작업 닫기', mobile).tap()
  await mobile.getByRole('list', { name: '개인 작업대' }).getByRole('button', { name: new RegExp(colleagueNoteTitle) }).tap()
  const mobileDialog = mobile.getByRole('dialog')
  const mobileOpinion = mobileDialog.getByText(proposal.inventor, { exact: true })
  await mobileOpinion.waitFor()
  await mobileOpinion.scrollIntoViewIfNeeded()
  if (captures) await mobile.waitForTimeout(300)
  await capture('mobile-colleague-opinion', mobile)
  await button('작업 닫기', mobile).tap()
  await button('스크럼 열기', mobile).tap()
  await mobileDialog.getByText(scrumProposal.critic, { exact: true }).first().waitFor()
  if (captures) await mobile.waitForTimeout(300)
  await capture('mobile-scrum', mobile)
  await button('스크럼 닫기', mobile).tap()
  await button('로그아웃', mobile).tap()
  assert.deepEqual(pageErrors, [])
  assert.ok(requests.some(req => req.path === '/api/tasks/' + legacyId + '/publication' && req.method === 'PUT'))
  assert.ok(requests.filter(req => req.path.startsWith('/api/workshop')).every(req => req.auth === 'Bearer ' + owner))
  console.log('PASS: protected worktable, legacy-ID continuation and publication, private notes, colleagues and retry, scrum settings and decisions, existing-task linking, anonymous isolation, keyboard and mobile touch (' + (backend ? 'actual backend + synthetic models' : 'synthetic Gateway fixture') + ')')
} catch (error) {
  if (browser && captures) {
    for (const context of browser.contexts()) for (const page of context.pages()) {
      await mkdir(captures, { recursive: true })
      await page.screenshot({ path: join(captures, 'failure-' + randomUUID() + '.png') })
      console.error('Failure page:', await page.locator('body').innerText())
    }
  }
  throw error
} finally {
  await browser?.close()
  await vite?.close()
  for (const server of [api, hermes, model]) if (server) { server.closeAllConnections(); await new Promise(done => server.close(done)) }
  await backend?.close()
  await rm(directory, { recursive: true, force: true })
}
