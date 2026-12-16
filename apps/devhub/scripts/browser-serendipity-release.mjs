import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium, devices, webkit } from 'playwright'
import { build, preview } from 'vite'
import prepared from '../src/serendipity/prepared-ideas.json' with { type: 'json' }
import { archiveModel } from '../src/serendipity/prepared-format.js'

const ideasPath = '/api/devhub/lab/serendipity/ideas'
let allowedOrigin
let responseStatus = 401
let credentialedCors = false
let posts = 0
let preflights = 0
const gateway = createServer((request, response) => {
  if (request.url !== ideasPath || request.headers.origin !== allowedOrigin) {
    response.writeHead(403).end()
    return
  }
  if (request.method === 'OPTIONS') preflights++
  if (!credentialedCors) {
    if (request.method === 'POST') posts++
    response.writeHead(401).end()
    return
  }
  response.setHeader('Access-Control-Allow-Origin', allowedOrigin)
  response.setHeader('Access-Control-Allow-Credentials', 'true')
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (request.method === 'OPTIONS') { response.writeHead(204).end(); return }
  assert.equal(request.method, 'POST')
  assert.equal(request.headers.authorization, undefined)
  posts++
  const body = responseStatus === 200
    ? { title: '새로운 연결', description: '서로 다른 단어를 한 장면에서 연결했어요.', model: 'GPT-6.1 Terra' }
    : responseStatus === 503 ? { code: 'serendipity_disabled' } : {}
  response.writeHead(responseStatus, { 'Content-Type': 'application/json' })
    .end(JSON.stringify(body))
})
gateway.listen(0, '127.0.0.1')
await once(gateway, 'listening')

const outDir = await mkdtemp(join(tmpdir(), 'devhub-serendipity-release-'))
const gatewayOrigin = 'http://127.0.0.1:' + gateway.address().port
delete process.env.VITE_DEVHUB_SERENDIPITY_GENERATION_ENABLED
const start = prepared.find(card => card.title === '오늘의 짐, 둘이 드는 정원')
const reused = prepared.find(card => card.title === '둘만의 숨등')
assert.ok(start && reused)
const storedStart = {
  words: start.words.map(label => ({ label, kind: 'general' })),
  idea: { title: start.title, description: start.description, model: archiveModel, origin: 'archive' },
}
const feeds = [
  { id: 'github', keyword: '오픈소스', title: 'example/fixture', url: 'https://github.com/example/fixture' },
  { id: 'geeknews', keyword: '작업 기록', title: '작업 기록 도구', url: 'https://news.hada.io/topic?id=5' },
]
const browsers = [
  { label: 'desktop Chromium', engine: chromium, options: { viewport: { width: 1440, height: 900 } } },
  { label: 'mobile WebKit', engine: webkit, options: devices['iPhone 13'] },
]

async function exercise(profile, optedIn) {
  const browser = await profile.engine.launch()
  try {
    const page = await browser.newPage({ ...profile.options, serviceWorkers: 'block' })
    let browserPosts = 0
    await page.route('**' + ideasPath, route => {
      if (route.request().method() === 'POST') browserPosts++
      return route.request().url() === gatewayOrigin + ideasPath ? route.continue() : route.abort()
    })
    await page.route('**/api/serendipity-trends', route => route.fulfill({ json: {
      sources: feeds.map(({ id, ...entry }) => ({
        id, status: 'fresh', updatedAt: new Date().toISOString(), entries: [entry],
      })),
    } }))
    await page.addInitScript(item => {
      const key = 'devhub.serendipity.shelf.v1'
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([item]))
    }, storedStart)

    const button = name => page.getByRole('button', { name, exact: true })
    const card = page.getByRole('region', { name: '생성된 아이디어' })
    const heading = name => card.getByRole('heading', { name, exact: true })
    const dialog = page.getByRole('dialog')
    async function restore(title) {
      await button('보관함 열기').click()
      await dialog.getByText(title, { exact: true }).click()
      await heading(title).waitFor()
    }
    async function replace(keyword, index) {
      await button('키워드 찾기').click()
      await dialog.getByRole('searchbox').fill(keyword)
      await dialog.getByRole('button', { name: keyword, exact: true }).click()
      await dialog.locator('.ser-replace button').nth(index).click()
    }

    await page.goto(allowedOrigin + '/lab/serendipity')
    await card.locator('.ser-meta small').waitFor()
    if (!optedIn) {
      const first = await card.locator('h2').textContent()
      await button('다시 섞기').click()
      await page.waitForFunction(title => document.querySelector('.ser-idea h2')?.textContent !== title, first)
      await page.getByRole('button', { name: /트렌드.*공개 작업/ }).click()
      for (const feed of feeds) {
        const source = dialog.getByRole('link', { name: feed.title })
        await source.waitFor()
        assert.equal(await source.getAttribute('href'), feed.url)
      }
      await button('닫기').click()
    }
    await restore(start.title)
    await button('커플 고정').click()
    assert.equal(await button('커플 고정').getAttribute('aria-pressed'), 'true')
    await replace('공기계', 1)
    await heading(reused.title).waitFor()
    assert.equal(await button('커플 고정').getAttribute('aria-pressed'), 'true')
    assert.match(await card.locator('.ser-meta small').textContent(), /사전 선별/)
    await button('아이디어 보관').click()
    await button('AI와 이어가기').click()
    assert.ok((await dialog.getByRole('textbox', { name: 'AI 대화 시작 문장' }).inputValue()).includes(reused.title))
    await button('닫기').click()

    await replace('카메라', 1)
    await heading('준비한 아이디어를 둘러보세요').waitFor()
    assert.match(await card.locator('p').textContent(), /새 조합 생성은 지금 이용할 수 없어요/)
    assert.equal(await card.getByRole('button', { name: /다시 시도|생성 계속|로그인/ }).count(), 0)
    if (!optedIn) {
      await button('다시 섞기').click()
      await heading('준비한 아이디어를 둘러보세요').waitFor()
      assert.equal(await button('카메라 고정').getAttribute('aria-pressed'), 'true')
      await page.goBack()
    }
    await page.goBack()
    await heading(reused.title).waitFor()
    await page.reload()
    await restore(reused.title)
    await wait(500)
    assert.equal(browserPosts, optedIn ? 1 : 0)
    console.log(profile.label + ' · ' + (optedIn ? 'unavailable Gateway ' + responseStatus : 'default release')
      + ' · prepared, search, saved and follow-up verified · generation POSTs ' + browserPosts)
    if (optedIn) {
      responseStatus = 200
      await replace('우산', 1)
      await heading('새로운 연결').waitFor()
      assert.match(await card.locator('.ser-meta small').textContent(), /모델 · GPT-6\.1 Terra$/)
      assert.equal(browserPosts, 2)
    }
  } finally { await browser.close() }
}

try {
  for (const optedIn of [false, true]) {
    const config = {
      envFile: false,
      build: { outDir, emptyOutDir: true },
      logLevel: 'error',
      define: {
        'import.meta.env.VITE_DEVHUB_SERENDIPITY_GATEWAY_ORIGIN': JSON.stringify(gatewayOrigin),
        ...(optedIn && { 'import.meta.env.VITE_DEVHUB_SERENDIPITY_GENERATION_ENABLED': '"true"' }),
      },
    }
    await build(config)
    const app = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } })
    try {
      allowedOrigin = new URL(app.resolvedUrls.local[0]).origin
      credentialedCors = optedIn
      for (const [index, profile] of browsers.entries()) {
        const before = posts
        const beforePreflights = preflights
        responseStatus = index === 0 ? 401 : 503
        await exercise(profile, optedIn)
        assert.equal(posts - before, optedIn ? 2 : 0)
        if (!optedIn) {
          assert.equal(preflights, beforePreflights)
          console.log(profile.label + ' · unconfigured Gateway without CORS · generation preflights 0')
        }
      }
    } finally { await app.close() }
  }
} finally {
  gateway.closeAllConnections()
  await new Promise(resolve => gateway.close(resolve))
  await rm(outDir, { recursive: true, force: true })
}
