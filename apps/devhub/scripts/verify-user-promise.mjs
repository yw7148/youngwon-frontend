// Optional browser regression test. Mock replies are isolated to Playwright;
// neither the deployed app nor the development server includes a mock mode.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const origin = process.env.DEVHUB_TEST_ORIGIN || 'http://127.0.0.1:5173'
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
})
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } })
const errors = []
page.on('pageerror', error => errors.push(error.message))
const screenshot = async name => {
  if (!process.env.SCREENSHOT_DIR) return
  await mkdir(process.env.SCREENSHOT_DIR, { recursive: true })
  await page.screenshot({ path: process.env.SCREENSHOT_DIR + '/' + name + '.png', fullPage: true })
}
const idea = '혼자 일하는 사람이 오늘 할 일을 쉽게 정하도록 돕기'
const firstAnswer = '여러 고객 일을 혼자 맡는 프리랜서'
const secondAnswer = '혼자 운영하는 온라인 쇼핑몰 사장'
const editedCriterion = '월요일 오전 10시까지 오늘 우선순위 세 개를 직접 정할 수 있음'
const field = (value, evidence = [], assumption = '') => ({ value, evidence, assumption })

try {
  // Real app and real unconfigured server boundary, no intercept yet.
  await page.goto(origin)
  await page.getByRole('link', { name: '아이디어 발견하기' }).click()
  await page.getByRole('heading', { name: '사용자에게 뭘 제공할까?' }).waitFor()
  await page.getByText('AI 모델 미설정', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '대화 시작 ↑' }).isDisabled(), true)
  const status = await page.request.get(origin + '/api/user-promise')
  assert.deepEqual(await status.json(), { configured: false })
  await screenshot('01-unconfigured')

  // Mock ONLY the model API boundary; exercise real React UI and localStorage.
  let fail = false
  const requests = []
  await page.route('**/api/user-promise', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { configured: true } })
    const payload = route.request().postDataJSON()
    requests.push(payload)
    if (fail) {
      fail = false
      return route.fulfill({ status: 502, json: { error: 'provider' } })
    }
    const answer = payload.turns.at(-1).answer
    const isFirst = payload.turns.length === 1
    const audience = isFirst ? '' : answer
    return route.fulfill({ json: {
      question: isFirst ? '혼자 일하는 사람 중 어떤 분에게 가장 필요한가요?' :
        answer === firstAnswer ? '고객 마감이 겹칠 때 구체적으로 무엇이 어려운가요?' : '상품 운영 중 어떤 업무가 밀리나요?',
      draft: {
        audience: field(audience, audience ? [audience] : []),
        context: field(isFirst ? '할 일 우선순위 결정이 어려움' : answer === firstAnswer ? '고객 프로젝트 일정이 겹침' : '주문과 상품 등록 일정이 겹침', [], '상황은 추가 확인 필요'),
        change: field('오늘 할 일을 직접 결정함', [idea]),
        criterion: field('우선순위 세 가지를 정할 수 있음', [], '세 가지는 검증할 가설'),
      },
      remaining: ['실제 업무 환경 확인'],
    } })
  })
  await page.reload()
  await page.getByText('AI 연결 설정 완료', { exact: true }).waitFor()
  await page.getByLabel('한 줄 아이디어').fill(idea)
  await page.getByRole('button', { name: '대화 시작 ↑' }).click()
  await page.getByText('혼자 일하는 사람 중 어떤 분에게 가장 필요한가요?', { exact: true }).waitFor()
  await page.getByLabel('검증 기준', { exact: true }).fill(editedCriterion)
  await page.getByLabel('질문에 답하기').fill(firstAnswer)
  fail = true
  await page.getByRole('button', { name: '답변 보내기 ↑' }).click()
  await page.getByRole('alert').getByText('AI 응답을 받지 못했습니다.', { exact: false }).waitFor()
  assert.equal(await page.getByLabel('질문에 답하기').inputValue(), firstAnswer)
  await screenshot('02-provider-error-mock')
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await page.getByText('고객 마감이 겹칠 때 구체적으로 무엇이 어려운가요?', { exact: true }).waitFor()
  assert.deepEqual(requests[1], requests[2])
  assert.equal(await page.getByLabel('대상 사용자', { exact: true }).inputValue(), firstAnswer)
  assert.equal(await page.getByLabel('검증 기준', { exact: true }).inputValue(), editedCriterion)
  assert.equal(await page.locator('.user-message').getByText(firstAnswer, { exact: true }).count(), 1)
  assert.ok(await page.getByText('사용자 발언 근거', { exact: true }).count() > 0)
  assert.ok(await page.getByText('AI 가설', { exact: true }).count() > 0)
  await screenshot('03-draft-mock')
  await page.getByRole('button', { name: '이 약속 확정하고 저장하기 ✓' }).click()
  await page.getByText('확정한 약속을 이 브라우저에 저장했습니다.').waitFor()
  await page.reload()
  await page.getByRole('region', { name: '확정한 약속' }).getByRole('button', { name: new RegExp(idea) }).click()
  await page.getByRole('heading', { name: '확정된 사용자 약속' }).waitFor()
  assert.equal(await page.locator('#promise-criterion').textContent(), editedCriterion)
  await screenshot('04-reopened')
  await page.getByRole('button', { name: '+ 새 대화' }).click()
  await page.getByLabel('한 줄 아이디어').fill(idea)
  await page.getByRole('button', { name: '대화 시작 ↑' }).click()
  await page.getByLabel('질문에 답하기').fill(secondAnswer)
  await page.getByRole('button', { name: '답변 보내기 ↑' }).click()
  await page.getByText('상품 운영 중 어떤 업무가 밀리나요?', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('대상 사용자', { exact: true }).inputValue(), secondAnswer)
  assert.equal(await page.getByLabel('상황과 불편', { exact: true }).inputValue(), '주문과 상품 등록 일정이 겹침')
  await page.getByRole('region', { name: '확정한 약속' }).getByRole('button', { name: new RegExp(idea) }).click()
  assert.equal(await page.locator('#promise-criterion').textContent(), editedCriterion)
  await page.getByRole('button', { name: '진행 중 대화로 돌아가기' }).click()
  assert.equal(await page.getByLabel('대상 사용자', { exact: true }).inputValue(), secondAnswer)
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await screenshot('05-mobile-mock')
  assert.deepEqual(errors, [])
  console.log('PASS: real unconfigured route; MOCK two differentiated interviews, failure/retry, retained edit, save/reload, new conversation isolation, mobile width; no page errors.')
} finally {
  await browser.close()
}
