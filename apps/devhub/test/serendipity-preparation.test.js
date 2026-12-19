import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import prepared from '../src/serendipity/prepared-ideas.json' with { type: 'json' }
import { validKeyword } from '../src/serendipity/keyword-policy.js'
import { preparedLibraryLimit, validatePrepared } from '../src/serendipity/prepared-format.js'
import {
  applyReviewedLibrary, exportKeywordReview, libraryDigest, requestPreparedResponse, writeJson,
} from '../scripts/serendipity-library.mjs'

const local = prepared.filter(entry => entry.origin === 'local')
const retained = prepared.filter(entry => entry.origin !== 'local')
const archiveCount = retained.filter(entry => entry.origin === 'archive').length
const now = Math.max(...local.map(entry => Date.parse(entry.generatedAt))) + 60_000
const timestamp = value => new Date(value).toISOString()

test('validates the enlarged library and limits inputs before reading cards', () => {
  assert.equal(validatePrepared(prepared).length, prepared.length)
  assert.throws(() => validatePrepared(Array(preparedLibraryLimit + 1)), /library size/)
})

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'serendipity-prepared-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const library = join(dir, 'ideas.json')
  await writeJson(library, prepared)
  const original = await readFile(library, 'utf8')
  return { dir, library, original, baseDigest: libraryDigest(original) }
}

function generation(secondsFromNow, observationOffset = -1000) {
  return structuredClone(local).map(entry => {
    const time = now + secondsFromNow * 1000
    return {
      ...entry, title: entry.title + ' 새 표본', generatedAt: timestamp(time),
      words: entry.words.map(word => typeof word === 'string' ? word : {
        ...word, observedAt: timestamp(time + observationOffset),
      }),
    }
  })
}

async function review(dir, baseDigest, entries, { name = 'candidate', errors = [], complete = true } = {}) {
  const candidate = join(dir, name + '.json')
  const batch = { baseDigest, expected: entries.length, complete, errors, entries }
  await writeJson(candidate, batch)
  const candidateDigest = libraryDigest(await readFile(candidate, 'utf8'))
  const accept = entries.flatMap((entry, index) => entry ? [index + 1] : [])
  return { candidate, candidateDigest, accept }
}

test('publishes a newer reviewed library, permits exact replay and rejects an older or equally timed batch', async t => {
  const f = await fixture(t)
  const candidate = generation(-5)
  const approved = await review(f.dir, f.baseDigest, candidate)
  assert.deepEqual(await applyReviewedLibrary(f.library, approved, now), {
    cards: prepared.length, archive: archiveCount, editorial: retained.length - archiveCount, local: local.length, duplicates: 0,
  })
  const installed = await readFile(f.library, 'utf8')
  assert.deepEqual(JSON.parse(installed), [...retained, ...candidate])
  await applyReviewedLibrary(f.library, approved, now)
  for (const [offset, name] of [[-20, 'old'], [-5, 'equal']]) {
    const entries = generation(offset)
    entries[0].description += ' 관람객이 이전 장면도 비교한다.'
    const conflict = await review(f.dir, libraryDigest(installed), entries, { name })
    await assert.rejects(applyReviewedLibrary(f.library, conflict, now), /generation must be newer/)
    assert.equal(await readFile(f.library, 'utf8'), installed)
  }
})

test('keeps the library when a feed regresses, the baseline changes, or a reviewed candidate is edited', async t => {
  const f = await fixture(t)
  const olderEntries = generation(-5).map((entry, index) => ({
    ...entry, words: entry.words.map((word, slot) => typeof word === 'string' ? word : {
      ...word, observedAt: timestamp(Date.parse(local[index].words[slot].observedAt) - 1000),
    }),
  }))
  const olderSources = await review(f.dir, f.baseDigest, olderEntries, { name: 'older-feed' })
  await assert.rejects(applyReviewedLibrary(f.library, olderSources, now), /source snapshot must be newer/)
  const staleBase = await review(f.dir, '0'.repeat(64), generation(-5), { name: 'wrong-base' })
  await assert.rejects(applyReviewedLibrary(f.library, staleBase, now), /changed since collection/)
  const approved = await review(f.dir, f.baseDigest, generation(-5))
  const spoiled = JSON.parse(await readFile(approved.candidate, 'utf8'))
  spoiled.entries[0].description += ' 관람실 남쪽 벽에서 확인한다.'
  await writeJson(approved.candidate, spoiled)
  await assert.rejects(applyReviewedLibrary(f.library, approved, now), /changed since review/)
  assert.equal(await readFile(f.library, 'utf8'), f.original)
  assert.ok((await readdir(f.dir)).every(file => file.endsWith('.json')))
})

test('a partial failure leaves the full library and competing applies publish only one update', async t => {
  const f = await fixture(t)
  const interrupted = await review(f.dir, f.baseDigest, generation(-5), { name: 'interrupted', complete: false })
  await assert.rejects(applyReviewedLibrary(f.library, interrupted, now), /without failed rows/)
  const partial = await review(f.dir, f.baseDigest, [...generation(-5), null], { name: 'partial', errors: [local.length + 1] })
  await assert.rejects(applyReviewedLibrary(f.library, partial, now), /without failed rows/)
  const missing = await review(f.dir, f.baseDigest, [...generation(-5), null], { name: 'hidden-failure' })
  await assert.rejects(applyReviewedLibrary(f.library, missing, now), /without failed rows/)
  const invalid = await review(f.dir, f.baseDigest, [...generation(-5), { origin: 'local' }], { name: 'invalid' })
  invalid.accept.pop()
  await assert.rejects(applyReviewedLibrary(f.library, invalid, now), /Invalid prepared card/)
  assert.equal(await readFile(f.library, 'utf8'), f.original)

  const left = generation(-10)
  const right = generation(-5)
  const a = await review(f.dir, f.baseDigest, left, { name: 'left' })
  const b = await review(f.dir, f.baseDigest, right, { name: 'right' })
  const outcomes = await Promise.allSettled([applyReviewedLibrary(f.library, a, now), applyReviewedLibrary(f.library, b, now)])
  assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1)
  const winner = outcomes[0].status === 'fulfilled' ? left : right
  assert.deepEqual(JSON.parse(await readFile(f.library, 'utf8')), [...retained, ...winner])
  assert.ok((await readdir(f.dir)).every(file => file.endsWith('.json')))
})

test('exports only normalized approved words and keeps prior exports when current feed evidence expires', async t => {
  const f = await fixture(t)
  const output = join(f.dir, 'public-keywords.json')
  const count = await exportKeywordReview(f.library, output, now)
  const original = await readFile(output, 'utf8')
  const list = JSON.parse(original)
  assert.deepEqual(Object.keys(list), ['version', 'keywords'])
  assert.equal(list.version, 1)
  assert.equal(list.keywords.length, count)
  assert.ok(list.keywords.length >= 2822 && list.keywords.length <= 8192)
  assert.deepEqual(list.keywords, [...new Set(list.keywords)].sort())
  assert.ok(list.keywords.every(word => validKeyword(word) && word === word.normalize('NFC').toLowerCase()))
  assert.ok(list.keywords.includes('zruby') && list.keywords.includes('부동산'))
  assert.ok(list.keywords.includes('사용자 약속') && list.keywords.includes('pr 리뷰'))
  await assert.rejects(exportKeywordReview(f.library, output, now), { code: 'EEXIST' })
  await assert.rejects(exportKeywordReview(f.library, output, now + 24 * 60 * 60_000), /current reviewed collection/)
  assert.equal(await readFile(output, 'utf8'), original)
})

test('only uses the fixed local preparation request and rejects both external mode and redirects before inference', async t => {
  const expected = 'http://127.0.0.1:18781/internal/serendipity/prepare'
  const keywords = ['전시', '사진', '영상 편집']
  let mode = 'external'
  let externalCalls = 0
  let localCalls = 0
  const requests = []
  const fixture = createServer(async (request, response) => {
    requests.push(request.url)
    if (request.url === '/api/devhub/lab/serendipity/ideas') {
      externalCalls++
      response.writeHead(500).end()
      return
    }
    assert.equal(request.url, '/internal/serendipity/prepare')
    assert.equal(request.method, 'POST')
    assert.equal(request.headers['x-devhub-serendipity-prepare'], 'local-qwen')
    assert.equal(request.headers.origin, undefined)
    assert.equal(request.headers['content-type'], 'application/json')
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    assert.deepEqual(JSON.parse(Buffer.concat(chunks)), { keywords })
    if (mode === 'external') response.writeHead(404).end()
    else if (mode === 'redirect') response.writeHead(307, { Location: '/api/devhub/lab/serendipity/ideas' }).end()
    else if (mode === 'limited') response.writeHead(429, { 'Retry-After': '12' }).end()
    else {
      localCalls++
      response.writeHead(200).end(JSON.stringify({ title: '로컬 응답', description: '가상 장면', model: 'Qwen3 4B' }))
    }
  })
  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  t.after(() => new Promise(resolve => fixture.close(resolve)))
  const fetchSource = (url, options) => {
    assert.equal(url, expected)
    return fetch(new URL(new URL(url).pathname, 'http://127.0.0.1:' + fixture.address().port), options)
  }

  assert.equal((await requestPreparedResponse(keywords, fetchSource)).status, 404)
  mode = 'redirect'
  await assert.rejects(requestPreparedResponse(keywords, fetchSource))
  mode = 'limited'
  const limited = await requestPreparedResponse(keywords, fetchSource)
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('Retry-After'), '12')
  assert.equal(externalCalls, 0)
  assert.equal(localCalls, 0)
  mode = 'local'
  assert.equal((await (await requestPreparedResponse(keywords, fetchSource)).json()).model, 'Qwen3 4B')
  assert.equal(externalCalls, 0)
  assert.equal(localCalls, 1)
  assert.deepEqual(requests, Array(4).fill('/internal/serendipity/prepare'))
})
