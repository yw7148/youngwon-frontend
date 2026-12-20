// The public page runs against intercepted fixture responses only.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const captureDir = process.env.DEVHUB_CAPTURE_DIR && resolve(process.env.DEVHUB_CAPTURE_DIR)
const publicEndpoint = 'https://devhub-api.youngwon.me/api/public/notes'
const publicationDate = '2026-12-10T12:00:00Z'
const idea = {
  id: 'fixture-idea',
  title: '실험실 도구에 샘플 넣기',
  memo: '처음 열 때 바로 눌러 볼 예시가 있으면 좋겠다.',
  publishedAt: publicationDate,
  link: null,
}
const resolved = {
  id: 'fixture-resolved',
  title: '[해결] 길어진 제목이 카드 밖으로 나가던 문제',
  memo: '휴대폰에서 긴 주소가 메모 폭을 밀어냈다.\n\n주소 중간에도 줄바꿈이 되도록 바꿨다.',
  publishedAt: publicationDate,
  link: 'https://example.org/fixture',
}
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const homeAssets = new Set([
  '/',
  '/favicon.ico',
  '/icons/devhub-180.png',
  '/icons/flight/light-small.svg',
  '/icons/flight/dark-small.svg',
  '/icons/flight/light-large.svg',
  '/icons/flight/dark-large.svg',
])

async function verify(engine, device, viewport) {
  const browser = await engine.launch()
  try {
    const context = await browser.newContext({ viewport, hasTouch: device === 'mobile', isMobile: device === 'mobile', locale: 'ko-KR', reducedMotion: 'reduce' })
    await context.addCookies([{ name: 'fixture-session', value: 'synthetic-cookie', url: publicEndpoint }])
    let fixture = { json: [] }
    let reads = 0
    const violations = []
    await context.route('**/*', async route => {
      const request = route.request()
      if (request.url() === publicEndpoint && request.method() === 'GET') {
        const headers = await request.allHeaders()
        if (headers.authorization || headers.cookie) violations.push('Credentials on public read')
        reads++
        return route.fulfill({ ...fixture, headers: { 'access-control-allow-origin': origin } })
      }
      const url = new URL(request.url())
      if (url.origin === origin && request.method() === 'GET' && (homeAssets.has(url.pathname) || url.pathname.startsWith('/assets/'))) return route.continue()
      violations.push(request.method() + ' ' + request.url())
      return route.abort()
    })

    const page = await context.newPage()
    page.on('pageerror', error => violations.push(error.message))
    const lab = page.getByRole('heading', { name: '실험실', exact: true })
    const desk = page.getByRole('list', { name: '공개 포스트잇' })
    const error = page.getByRole('status')
    const dialog = page.getByRole('dialog')
    const read = () => page.waitForResponse(publicEndpoint)
    async function capture(name) {
      if (!captureDir) return
      await mkdir(captureDir, { recursive: true })
      await page.screenshot({ path: join(captureDir, device + '-' + name + '.png'), animations: 'disabled' })
    }
    async function refresh(event) {
      const response = read()
      await page.evaluate(event => {
        window.dispatchEvent(event === 'focus' ? new Event(event) : new PageTransitionEvent(event, { persisted: true }))
      }, event)
      return (await response).status()
    }

    const initial = read()
    await page.goto(origin)
    assert.equal(await (await initial).text(), '[]')
    await lab.waitFor()
    assert.equal(await desk.count(), 0)
    assert.equal(await error.count(), 0)
    const introEnd = await page.locator('.desk-intro').evaluate(element => element.getBoundingClientRect().bottom)
    assert.ok((await lab.boundingBox()).y - introEnd < 48, 'Empty list should leave the lab close to the intro')
    await capture('empty')
    assert.equal(await page.getByRole('navigation', { name: '사이트 메뉴' }).getByRole('link', { name: '작업실' }).getAttribute('aria-current'), 'page')
    if (device === 'desktop') {
      await page.keyboard.press('Tab')
      assert.equal(await page.locator(':focus').innerText(), '본문 바로가기')
      await page.keyboard.press('Enter')
      assert.equal(await page.locator(':focus').getAttribute('id'), 'main')
    }

    fixture = { status: 503, json: { error: 'fixture failure' } }
    assert.equal(await refresh('focus'), 503)
    await error.getByText('공개 포스트잇을 불러오지 못했어요.').waitFor()
    assert.equal(await desk.count(), 0)
    assert.ok(await lab.isVisible())

    fixture = { json: [idea] }
    assert.equal(await refresh('focus'), 200)
    const ideaButton = desk.getByRole('button', { name: new RegExp(idea.title) })
    await ideaButton.waitFor()
    assert.equal(await desk.getByRole('listitem').count(), 1)
    assert.equal(await error.count(), 0)
    assert.equal(await ideaButton.getAttribute('aria-haspopup'), 'dialog')
    if (device === 'desktop') {
      await ideaButton.focus()
      await page.keyboard.press('Enter')
    } else {
      await ideaButton.tap()
    }
    await dialog.getByRole('heading', { name: idea.title }).waitFor()
    assert.equal(await dialog.getAttribute('aria-label'), idea.title)
    assert.equal(await dialog.getByRole('link').count(), 0)
    const close = dialog.getByRole('button', { name: '메모 닫기' })
    if (device === 'desktop') {
      assert.ok(await close.evaluate(element => document.activeElement === element))
      await page.keyboard.press('Escape')
    } else {
      await close.tap()
    }
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await ideaButton.evaluate(element => document.activeElement === element))

    fixture = { json: [idea, resolved] }
    await refresh('pageshow')
    const resolvedButton = desk.getByRole('button', { name: /\[해결\]/ })
    await resolvedButton.waitFor()
    assert.deepEqual(await desk.locator('.note-title').allTextContents(), [idea.title, resolved.title])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width)
    await page.evaluate(() => window.scrollTo(0, 0))
    await capture('posts')

    fixture = { json: [
      idea, resolved,
      { ...idea, id: 'third', title: '세 번째 생각' },
      { ...idea, id: 'fourth', title: '네 번째 생각' },
    ] }
    await refresh('focus')
    await desk.getByRole('button', { name: /네 번째 생각/ }).waitFor()
    const papers = await desk.getByRole('button').evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().toJSON()))
    assert.equal(papers.length, 4)
    for (const [index, paper] of papers.entries()) {
      assert.ok(paper.left >= 0 && paper.right <= viewport.width)
      for (const next of papers.slice(index + 1)) {
        assert.ok(paper.right <= next.left || paper.bottom <= next.top, 'Notes stay separate and in reading order')
      }
    }
    if (device === 'desktop') {
      assert.ok(papers[1].top < papers[0].bottom && papers[3].top < papers[2].bottom)
      assert.ok(papers[2].top > papers[1].bottom)
    } else {
      assert.ok(papers.slice(1).every((paper, i) => papers[i].bottom <= paper.top))
    }
    await capture('four-posts')
    await resolvedButton.click()
    assert.equal(await dialog.locator('.published-memo').textContent(), resolved.memo)
    assert.equal(await dialog.getByRole('link', { name: '공개 링크' }).getAttribute('href'), resolved.link)

    fixture = { json: [idea] }
    await refresh('focus')
    await resolvedButton.waitFor({ state: 'detached' })
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await page.locator('#main').evaluate(element => document.activeElement === element))
    assert.equal(await desk.getByRole('listitem').count(), 1)
    assert.ok(reads >= 5)
    assert.deepEqual(violations, [])
  } finally {
    await browser.close()
  }
  console.log(device + ': empty, error, single, multiple, links, unpublish, focus, anonymous requests')
}

try {
  await verify(chromium, 'desktop', { width: 1440, height: 960 })
  await verify(webkit, 'mobile', { width: 390, height: 844 })
} finally {
  await server.close()
}
