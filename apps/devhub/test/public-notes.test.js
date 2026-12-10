import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { notes } from '../src/notes.ts'

test('curated worktable notes each link to a distinct public artifact', async () => {
  const urls = new Set()
  const ids = new Set()
  const dist = new URL('../dist/assets/', import.meta.url)
  const scripts = (await readdir(dist)).filter(name => name.endsWith('.js'))
  const output = (await Promise.all(scripts.map(name => readFile(new URL(name, dist), 'utf8')))).join('\n')

  for (const note of notes) {
    assert.ok(!ids.has(note.id))
    assert.ok(!urls.has(note.url))
    ids.add(note.id)
    urls.add(note.url)
    assert.match(note.url, /^https:\/\/(?:github\.com\/yw7148\/[^/]+\/pull\/\d+|blog\.youngwon\.me\/posts\/[^/]+\/)$/)
    for (const field of ['kind', 'topic', 'title', 'memo', 'reason', 'result', 'linkLabel']) {
      assert.ok(note[field].trim(), note.id + ': ' + field)
    }
    assert.ok(output.includes(note.url), 'Missing public artifact link in build: ' + note.url)
  }

  assert.equal(notes.filter(note => note.url === 'https://github.com/yw7148/youngwon-frontend/pull/31').length, 1)
})
