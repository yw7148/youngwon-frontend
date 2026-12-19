import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createTrendReader, parseGeekNews, parseGithubTrending,
} from '../server/serendipity-trends.js'
import { validKeyword } from '../src/serendipity/keyword-policy.js'
import groups from '../src/serendipity/words.json' with { type: 'json' }

const github = `<h2><a href="/outside/not-trending">Ignore</a></h2>
<article class="Box-row">
  <h2 class="h3"><a data-meta="x" href="/example/current">Project</a></h2>
  <p class="col-9 muted">An open-source video editor.</p>
  <a href="/example/current/stargazers">Stars</a>
</article>
<article class="Box-row"><h2><a href="/example/unsafe?query=yes">Invalid path</a></h2></article>`
const geeknews = `<feed><title>GeekNews</title>
<entry><title><![CDATA[Show GN: 셀 편집 & 변경 관리]]></title>
<id>https://news.hada.io/topic?id=123</id>
<link href="https://untrusted.example/a"/><content>운영체제</content></entry>
<entry><title>민사소송</title><id>https://untrusted.example/a</id></entry>
</feed>`

test('preserves all approved general terms and the public API format', () => {
  const words = groups.flatMap(group => group.entries)
  assert.equal(new Set(groups.map(group => group.category)).size, 82)
  assert.equal(words.length, 2822)
  assert.equal(new Set(words.map(word => word.toLowerCase())).size, words.length)
  assert.ok(words.every(validKeyword))
})

test('extracts current source entries and only forms links to known hosts', () => {
  assert.deepEqual(parseGithubTrending(github), [
    { keyword: '영상 편집', title: 'example/current', url: 'https://github.com/example/current' },
  ])
  assert.deepEqual(parseGeekNews(geeknews), [
    { keyword: '셀 편집', title: 'Show GN: 셀 편집 & 변경 관리', url: 'https://news.hada.io/topic?id=123' },
  ])
})

test('maps feed terms from the headline without treating Agent Orange as AI agents', () => {
  const titles = ['Agent Orange 노출 연구', '바이브 코딩 도구', '빠른 메모리 할당기', 'AI 에이전트 개발']
  const xml = titles.map((title, index) =>
    `<entry><id>https://news.hada.io/topic?id=${index + 1}</id><title>${title}</title></entry>`).join('')
  assert.deepEqual(parseGeekNews(xml).map(entry => [entry.keyword, entry.url]), [
    ['바이브 코딩', 'https://news.hada.io/topic?id=2'],
    ['메모리 할당', 'https://news.hada.io/topic?id=3'],
    ['에이전트', 'https://news.hada.io/topic?id=4'],
  ])
})

test('drops sensitive feed entries before normalization or display', () => {
  const repo = (name, description = '') =>
    `<article class="Box-row"><h2><a href="/example/${name}">Repo</a></h2><p class="col-9">${description}</p></article>`
  const entry = (id, title) => `<entry><id>https://news.hada.io/topic?id=${id}</id><title>${title}</title></entry>`
  assert.deepEqual(parseGithubTrending([
    repo('localhost', 'video editor'), repo('010-0000-0000'), repo('sk-demo000000000000'),
    repo('010_0000_0000', 'video editor'), repo('team_010_0000_0000_tool', 'video editor'),
    repo('010__0000__0000', 'video editor'),
    repo('normal-tool'),
  ].join('')), [{ keyword: 'normal tool', title: 'example/normal-tool', url: 'https://github.com/example/normal-tool' }])
  assert.deepEqual(parseGeekNews([
    entry(1, '셀 편집 + demo&#X40;example.invalid'), entry(2, '민사소송 010 0000 0000'),
    entry(3, '에이전트 &#X6C;ocalhost'), entry(4, '에이전트 000000-1000000'),
    entry(5, '영상 편집 010.0000.0000'), entry(6, 'Node.js 셀 편집'),
  ].join('')).map(entry => entry.title), ['Node.js 셀 편집'])
  assert.ok(validKeyword('API key'))
  assert.ok(!validKeyword('localhost'))
  assert.ok(!validKeyword('010 0000 0000'))
})

test('decodes entities once while leaving CDATA literal', () => {
  const titles = [
    '셀 편집 &AMP; &#X27;도구&#39; &amp;#39; &#X110000; &#xD800;',
    '<![CDATA[민사소송 &AMP; &#X27;]]>',
    '새 도구 &AMP; <![CDATA[운영체제 &AMP;]]> 기능 &#X27;모음&#39;',
  ]
  const xml = titles.map((title, index) =>
    `<entry><id>https://news.hada.io/topic?id=${index + 1}</id><title>${title}</title></entry>`).join('')
  assert.deepEqual(parseGeekNews(xml).map(entry => entry.title), [
    "셀 편집 & '도구' &#39;", '민사소송 &AMP; &#X27;', "새 도구 & 운영체제 &AMP; 기능 '모음'",
  ])
})

test('shares revalidations, preserves last success, and retries individual failed sources', async () => {
  let clock = Date.UTC(2026, 0, 1)
  let calls = 0
  let githubDown = false
  let geekNewsDown = true
  const read = createTrendReader({
    now: () => clock,
    fetchSource: async (url, options) => {
      calls++
      assert.equal(options.redirect, 'error')
      assert.ok(options.signal)
      const isGithub = url === 'https://github.com/trending'
      const down = isGithub ? githubDown : geekNewsDown
      return down ? new Response(null, { status: 502 }) : new Response(isGithub ? github : geeknews)
    },
  })
  const [first, duplicate] = await Promise.all([read(), read()])
  assert.deepEqual(first, duplicate)
  assert.equal(calls, 2)
  assert.deepEqual(first.sources.map(feed => feed.status), ['fresh', 'unavailable'])
  const originalDate = first.sources[0].updatedAt

  geekNewsDown = false
  clock += 2 * 60_000 + 1
  assert.deepEqual((await read()).sources.map(feed => feed.status), ['fresh', 'fresh'])
  assert.equal(calls, 3)

  githubDown = true
  clock += 28 * 60_000
  const fallback = (await read()).sources
  assert.deepEqual(fallback.map(feed => feed.status), ['stale', 'fresh'])
  assert.equal(fallback[0].updatedAt, originalDate)
  assert.deepEqual(fallback[0].entries, first.sources[0].entries)
  assert.equal(calls, 4)

  githubDown = false
  clock += 2 * 60_000
  const recovered = (await read()).sources
  assert.deepEqual(recovered.map(feed => feed.status), ['fresh', 'fresh'])
  assert.notEqual(recovered[0].updatedAt, originalDate)
})
