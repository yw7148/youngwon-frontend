// Run against a disposable loopback Gateway with synthetic users and SQLite.
// Every model-generating action goes through the real workroom buttons.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parse, parseNumberAndBigInt } from 'lossless-json'
import { chromium } from 'playwright'
import { createServer } from 'vite'

function required(name) {
  const value = process.env[name]
  if (!value) throw new Error('Set ' + name + ' for the isolated interview run')
  return value
}

const gateway = new URL(required('DEVHUB_LIVE_GATEWAY'))
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(gateway.hostname) && gateway.protocol === 'http:' &&
  gateway.href === gateway.origin + '/', 'Use the disposable loopback Gateway origin')
const admin = required('DEVHUB_LIVE_ADMIN_TOKEN')
const ordinary = required('DEVHUB_LIVE_USER_TOKEN')
const port = Number(process.env.DEVHUB_LIVE_FRONTEND_PORT || '5173')
assert.ok(Number.isSafeInteger(port) && port > 0 && port <= 65535)
const captures = resolve(required('DEVHUB_CAPTURE_DIR'))
const modelTimeout = 90_000
const replayFile = process.env.DEVHUB_LIVE_REPLAY_FILE
const replay = replayFile && JSON.parse(await readFile(replayFile, 'utf8'))
const memo = replay ? replay.memo : '합성 인터뷰 · 주말 도서관 ' + Date.now() +
  '\n주말에 동네 도서관에서 아이와 함께 그림책을 찾기 쉽게 한다.'
const [title, ...memoLines] = memo.split('\n')
const otherTitle = '합성 분리 메모 · 전시 안내 ' + Date.now()
const criterion = '보호자가 2분 안에 대출 가능한 그림책 한 권의 서가 번호를 적으면 성공입니다.'
const answer = '대상은 주말에 아이와 처음 방문한 보호자입니다. 어린이 자료실에서 대출 가능한 그림책의 위치를 찾기 어렵습니다. ' + criterion
const manual = '어린이 자료실 입구에서 그림책 한 권의 서가 번호와 대출 가능 여부를 한 번에 확인한다.'
const followUp = '처음 방문한 보호자는 책 제목을 모르는 경우가 많고 주말 오후에는 안내 데스크도 붐빕니다. 그래서 입구에서 어느 서가로 가야 할지 헤맵니다.'
if (replay) assert.deepEqual(replay.answers, [answer, followUp], 'The replay must use the original synthetic answers')
const labels = ['대상 사용자', '상황', '겪는 불편', '제공할 변화', '관찰 가능한 확인 기준']
const protection = {}
const evidence = { memo, answer, followUp, expectedCriterion: criterion, protection }
const saveEvidence = () => writeFile(resolve(captures, 'interview-live-result.json'), JSON.stringify(evidence, null, 2) + '\n')
const errors = []
const shot = (target, name) => target.screenshot({ path: resolve(captures, name + '.png'), animations: 'disabled' })
let vite, browser, page

process.env.VITE_DEVHUB_API_ORIGIN = gateway.origin
process.env.VITE_DEVHUB_OIDC_ISSUER = ''
await mkdir(captures, { recursive: true })

try {
  execFileSync('npm', ['run', 'build:private', '--', '--mode', 'development'], { stdio: 'inherit', env: process.env })
  vite = await createServer({ mode: 'development', server: { port, strictPort: true, host: '127.0.0.1' } })
  await vite.listen()
  const origin = 'http://127.0.0.1:' + port
  browser = await chromium.launch(process.env.DEVHUB_CHROME ? { executablePath: process.env.DEVHUB_CHROME } : {})
  page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, locale: 'ko-KR' })
  page.on('pageerror', error => errors.push(error.message))

  const button = (target, name) => target.getByRole('button', { name, exact: true })
  const panel = target => target.getByRole('region', { name: '제품 설계자', exact: true })
  const field = (target, label) => panel(target).getByLabel(label, { exact: true })
  const card = (target, label) => target.getByRole('button', { name: new RegExp(label) })
  async function signIn(target, token = admin, navigate = true) {
    if (navigate) await target.goto(origin + '/admin')
    try { await target.getByLabel('관리자 키').fill(token) }
    catch { throw new Error('The synthetic login form was unavailable') }
    await button(target, '로그인').click()
  }

  function nextResponse(target, method, pattern) {
    return target.waitForResponse(response => response.url().startsWith(gateway.origin + '/api/') &&
      response.request().method() === method && pattern.test(new URL(response.url()).pathname))
  }

  async function submit(target, name, method, pattern, status) {
    const [response] = await Promise.all([nextResponse(target, method, pattern), button(target, name).click()])
    assert.equal(response.status(), status, name)
    return parse(await response.text(), null, parseNumberAndBigInt)
  }

  async function newMemo(name, memo) {
    await page.getByLabel('떠오른 생각').fill(name + '\n' + memo)
    await page.getByRole('radio', { name: '나만 기록' }).check()
    const result = await submit(page, '붙여 두기', 'POST', /^\/api\/notes$/, 201)
    await card(page, name).waitFor()
    return String(result.id)
  }

  async function openInterview(target, name) {
    await card(target, name).click()
    await button(target, '제품 설계자와 다듬기').click()
  }

  async function questionAfter(target, completedTurns = 0) {
    const prompt = panel(target).locator('.message--assistant').filter({ hasText: '제품 설계자의 질문' }).locator('p')
    const failed = panel(target).getByText('제품 설계자 응답을 받지 못했습니다.', { exact: true })
    if (completedTurns) {
      await panel(target).getByText('이전 대화 ' + completedTurns + '개', { exact: true })
        .or(failed).waitFor({ timeout: modelTimeout })
    } else {
      await prompt.or(failed).waitFor({ timeout: modelTimeout })
    }
    if (await failed.isVisible()) throw new Error('Hermes generation failed at turn ' + completedTurns)
    return await prompt.innerText()
  }

  const draftValues = async target => Object.fromEntries(await Promise.all(labels.map(async label =>
    [label, await field(target, label).inputValue()])))
  async function sourceEvidence(interview) {
    const entries = ['audience', 'situation', 'pain', 'desiredChange', 'successCriteria'].map((key, index) => [key, labels[index]])
    return Object.fromEntries(await Promise.all(entries.map(async ([key, label]) => [
      key, { field: interview.fields[key], rendered: await field(page, label).locator('..').innerText() },
    ])))
  }
  const showNearTop = target => target.evaluate(element => {
    const dialog = element.closest('dialog')
    if (dialog) dialog.scrollTop += element.getBoundingClientRect().top - dialog.getBoundingClientRect().top - 90
  })

  async function getInterview(noteId) {
    const response = await page.request.get(gateway.origin + '/api/interviews/notes/' + noteId, {
      headers: { Authorization: 'Bearer ' + admin },
    })
    assert.equal(response.status(), 200)
    return (await response.json()).interview
  }

  await signIn(page)
  await page.getByRole('heading', { name: '영원의 작업대' }).waitFor()
  const noteId = await newMemo(title, memoLines.join('\n'))
  const otherNoteId = await newMemo(otherTitle, '첫 전시 방문자가 안내판 위치를 확인할 수 있게 한다.')
  const noteRoute = new RegExp('^/api/interviews/notes/' + noteId + '$')
  const subRoute = suffix => new RegExp('^/api/interviews/notes/' + noteId + '/[^/]+/' + suffix + '$')

  await openInterview(page, title)
  await submit(page, '첫 질문 받기', 'POST', noteRoute, 202)
  const firstQuestion = await questionAfter(page)
  const before = await draftValues(page)
  await field(page, '질문에 답하기').scrollIntoViewIfNeeded()
  await shot(page, 'interview-live-first-question')
  Object.assign(evidence, { noteId, otherNoteId, firstQuestion, before, initialSources: await sourceEvidence(await getInterview(noteId)) })
  await saveEvidence()
  await field(page, '질문에 답하기').fill(answer)
  await submit(page, '답변 보내기', 'POST', subRoute('answers'), 202)
  const secondQuestion = await questionAfter(page, 1)
  const after = await draftValues(page)
  const afterAnswer = await getInterview(noteId)
  const criteriaField = field(page, '관찰 가능한 확인 기준').locator('..')
  const firstAnswerSources = await sourceEvidence(afterAnswer)
  const renderedCriteria = firstAnswerSources.successCriteria.rendered
  Object.assign(evidence, { secondQuestion, after, criterion: afterAnswer.fields.successCriteria, renderedCriteria, firstAnswerSources })
  await saveEvidence()
  await field(page, '대상 사용자').scrollIntoViewIfNeeded()
  await shot(page, 'interview-live-desktop-draft')
  await criteriaField.scrollIntoViewIfNeeded()
  await shot(page, 'interview-live-criterion')

  await field(page, '제공할 변화').fill(manual)
  await submit(page, '초안 수정 저장', 'PUT', subRoute('draft'), 200)
  await panel(page).getByText('직접 수정 · 유지', { exact: true }).waitFor()
  await field(page, '질문에 답하기').fill(followUp)
  await submit(page, '답변 보내기', 'POST', subRoute('answers'), 202)
  const thirdQuestion = await questionAfter(page, 2)
  const afterFollowUp = await getInterview(noteId)
  const followUpSources = await sourceEvidence(afterFollowUp)
  Object.assign(evidence, { thirdQuestion, followUpSources, lockedField: afterFollowUp.fields.desiredChange,
    persistedCriterion: afterFollowUp.fields.successCriteria })
  await saveEvidence()
  assert.equal(await field(page, '제공할 변화').inputValue(), manual)
  assert.equal(afterFollowUp.fields.desiredChange?.locked, true)

  await submit(page, '제품 약속 확정', 'PUT', subRoute('state'), 200)
  await panel(page).getByRole('heading', { name: '확정한 제품 약속' }).waitFor()
  await page.reload()
  await signIn(page, admin, false)
  await openInterview(page, title)
  await panel(page).getByRole('heading', { name: '확정한 제품 약속' }).waitFor()
  assert.ok(await panel(page).getByText(manual, { exact: true }).isVisible())
  await showNearTop(panel(page).getByRole('heading', { name: '확정한 제품 약속' }))
  await shot(page, 'interview-live-desktop-confirmed')
  await submit(page, '편집 다시 열기', 'PUT', subRoute('state'), 200)
  assert.equal(await field(page, '제공할 변화').inputValue(), manual)
  await submit(page, '제품 약속 확정', 'PUT', subRoute('state'), 200)
  await panel(page).getByRole('heading', { name: '확정한 제품 약속' }).waitFor()
  await button(page, '작업 닫기').click()
  await openInterview(page, otherTitle)
  await button(page, '첫 질문 받기').waitFor()
  assert.equal(await panel(page).getByText(manual, { exact: true }).count(), 0)
  assert.equal(await getInterview(otherNoteId), null)

  const foreign = await page.request.post(gateway.origin + '/api/interviews/notes/' + otherNoteId +
    '/' + afterAnswer.id + '/retry', {
    headers: { Authorization: 'Bearer ' + admin },
    data: { revision: afterFollowUp.revision, requestId: crypto.randomUUID() },
  })
  protection.crossNote = foreign.status()
  assert.equal(protection.crossNote, 404)

  const unauthenticated = await browser.newPage()
  await unauthenticated.goto(origin + '/admin')
  protection.privateBundle = (await unauthenticated.request.get(origin + '/api/admin-ui')).status()
  protection.anonymousInterview = (await unauthenticated.request.get(gateway.origin + '/api/interviews/notes/' + noteId)).status()
  assert.equal(protection.privateBundle, 401)
  assert.equal(protection.anonymousInterview, 401)
  assert.equal(await panel(unauthenticated).count(), 0)
  await signIn(unauthenticated, ordinary)
  await unauthenticated.getByText('관리자 권한이 없는 계정입니다.', { exact: false }).waitFor()
  protection.ordinaryInterview = (await unauthenticated.request.get(gateway.origin + '/api/interviews/notes/' + noteId, {
    headers: { Authorization: 'Bearer ' + ordinary },
  })).status()
  assert.equal(protection.ordinaryInterview, 403)
  const publicNotes = await (await unauthenticated.request.get(gateway.origin + '/api/public/notes')).text()
  assert.ok(!publicNotes.includes(title) && !publicNotes.includes(criterion) && !publicNotes.includes(manual))
  await unauthenticated.close()

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  mobile.on('pageerror', error => errors.push(error.message))
  await signIn(mobile)
  await openInterview(mobile, title)
  const confirmed = panel(mobile).getByRole('heading', { name: '확정한 제품 약속' })
  await confirmed.waitFor()
  const bounds = mobile.getByRole('dialog')
  assert.ok(await bounds.evaluate(element => element.scrollWidth <= element.clientWidth))
  await showNearTop(confirmed)
  await shot(mobile, 'interview-live-mobile-confirmed')

  await saveEvidence()
  assert.deepEqual(errors, [])
  const questionKeys = [firstQuestion, secondQuestion, thirdQuestion].map(question => question.replace(/[\s?？]/g, ''))
  assert.equal(new Set(questionKeys).size, 3, 'Interview questions repeated')
  assert.notEqual(before['대상 사용자'], after['대상 사용자'], 'The answer did not refine the audience')
  assert.match(after['대상 사용자'], /처음 방문한 보호자/)
  const observedCriterion = afterAnswer.fields.successCriteria
  assert.equal(observedCriterion?.source, 'owner')
  assert.ok(criterion.includes(observedCriterion.value) && observedCriterion.value.includes('2분 안에') &&
    observedCriterion.value.includes('서가 번호를 적으면'), 'The criterion must preserve the stated action and deadline')
  for (const key of ['audience', 'situation', 'successCriteria']) {
    const { field: draftField, rendered } = firstAnswerSources[key]
    assert.equal(draftField?.source, 'owner', key + ' should have direct user evidence')
    const support = draftField.evidence.find(item => item.kind === 'answer' &&
      answer.includes(item.text) && item.text.includes(draftField.value))
    assert.ok(support && rendered.includes('내 답변 · “' + support.text + '”'), key + ' should display the exact answer excerpt')
  }
  assert.deepEqual(afterFollowUp.fields.successCriteria, observedCriterion, 'The stated criterion changed without a new criterion')
  assert.ok(afterFollowUp.fields.desiredChange.evidence.some(item => item.kind === 'manual' && item.text === manual))
  assert.doesNotMatch(renderedCriteria, /AI 추정/)
  const repeatedObservationStart = [firstQuestion, secondQuestion, thirdQuestion].filter(question =>
    /(?:언제|시점부터|지점부터).{0,20}(?:관찰|기록)/u.test(question)).length > 1
  for (const [stage, sources, answers] of [
    ['first answer', firstAnswerSources, [answer]],
    ['second answer', followUpSources, [answer, followUp]],
  ]) {
    for (const [key, { field: draftField, rendered }] of Object.entries(sources)) {
      if (!draftField) continue
      assert.equal(rendered.includes('AI 추정'), draftField.source === 'inference' && !draftField.locked, stage + ' ' + key)
      for (const quote of draftField.evidence) {
        const texts = quote.kind === 'note' ? [memo] : quote.kind === 'manual' ? [manual] : answers
        const label = { note: '메모', answer: '내 답변', manual: '직접 수정' }[quote.kind]
        assert.ok(texts.some(body => body.includes(quote.text)), stage + ' ' + key + ' invalid excerpt')
        assert.ok(rendered.includes(label + ' · “' + quote.text + '”'), stage + ' ' + key + ' missing excerpt')
      }
    }
  }
  const situationBefore = afterAnswer.fields.situation
  const situationAfter = afterFollowUp.fields.situation
  const withoutPeriod = value => value.trim().replace(/[.。]+$/u, '')
  const unchangedSituation = Boolean(situationBefore && situationAfter &&
    withoutPeriod(situationBefore.value) === withoutPeriod(situationAfter.value))
  const changedSituationEvidence = unchangedSituation && situationBefore.source === 'owner' &&
    (situationAfter.source !== 'owner' || !isDeepStrictEqual(situationBefore.evidence, situationAfter.evidence))
  Object.assign(evidence, { repeatedObservationStart, unchangedSituation, changedSituationEvidence })
  await saveEvidence()
  console.log(JSON.stringify(evidence, null, 2))
  assert.equal(repeatedObservationStart, false, 'Asked about the observation start again')
  assert.equal(changedSituationEvidence, false, 'The unchanged situation lost or replaced its direct answer evidence')
} catch (error) {
  if (page) await shot(page, 'interview-live-last-screen')
  await saveEvidence()
  throw error
} finally {
  await browser?.close()
  await vite?.close()
}
