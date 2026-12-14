import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createTrendReader, parseGeekNews, parseGithubTrending,
} from '../server/serendipity-trends.js'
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
  assert.ok(words.every(word => word.length <= 28 && /^[가-힣A-Za-z0-9]+(?:[ -][가-힣A-Za-z0-9]+)*$/.test(word)))
})

test('extracts current source entries and only forms links to known hosts', () => {
  assert.deepEqual(parseGithubTrending(github), [
    { keyword: '영상 편집', title: 'example/current', url: 'https://github.com/example/current' },
  ])
  assert.deepEqual(parseGeekNews(geeknews), [
    { keyword: '셀 편집', title: 'Show GN: 셀 편집 & 변경 관리', url: 'https://news.hada.io/topic?id=123' },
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
