import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parse, stringify } from 'lossless-json'
import { createServer } from 'vite'

const [installedPackage, flag] = process.argv.slice(2)
if (!installedPackage || (flag && flag !== '--live-public')) {
  throw new Error('Usage: node scripts/compare-rest-sdk.mjs <installed SDK directory> [--live-public]')
}
const metadata = JSON.parse(await readFile(resolve(installedPackage, 'package.json'), 'utf8'))
assert.equal(metadata.name, '@youngwon/devhub-sdk')
assert.equal(metadata.version, '0.1.0')
const { createDevhubPublicClient } = await import(pathToFileURL(resolve(installedPackage, 'dist/index.js')))
const { createDevhubAdminClient } = await import(pathToFileURL(resolve(installedPackage, 'dist/admin.js')))
const vite = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  configFile: false,
  mode: 'production',
  appType: 'custom',
  server: { middlewareMode: true, ws: false },
})
const originalFetch = globalThis.fetch
const syntheticId = 9223372036854775807n
const uuid = '86b0095e-f6bb-4b81-a73f-ceba8dc22b29'
const token = 'synthetic-owner'
const access = { getToken: () => token, rejected: () => assert.fail('Unexpected authentication rejection') }
const signal = new AbortController().signal
const baseUrl = 'http://127.0.0.1'
let requests = [], payload, status = 200
const fetch = async (url, init) => {
  const request = url instanceof Request ? url : new Request(new URL(url, baseUrl), init)
  requests.push({
    url: new URL(request.url).pathname, method: request.method, cache: request.cache, redirect: request.redirect,
    authorization: request.headers.get('Authorization'), contentType: request.headers.get('Content-Type'),
    body: request.body ? parse(await request.text(), null, {
      parseNumber: text => /^-?\d+$/.test(text) && !Number.isSafeInteger(Number(text)) ? BigInt(text) : Number(text),
    }) : null,
  })
  return new Response(stringify(payload), { status })
}

try {
  const publicApi = await vite.ssrLoadModule('/src/public-api.ts')
  const workroom = await vite.ssrLoadModule('/private/api.ts')
  globalThis.fetch = fetch
  const anonymous = createDevhubPublicClient({ baseUrl, fetch })
  const admin = createDevhubAdminClient({ baseUrl, fetch })
  const id = syntheticId
  const input = { token, id }
  const requestId = { requestId: uuid }
  const publication = { title: '합성 제목', memo: '합성 메모', link: null }
  const publicNote = { ...publication, id: uuid, publishedAt: '2026-01-01T00:00:00Z' }
  const settings = { enabled: true, time: '11:30' }
  const submission = { ...requestId, memo: publication.memo, mode: 'discuss', roles: ['critic'] }
  const decision = { ...requestId, action: 'start', text: '합성 결정', task: id }
  const category = { category: 'design' }
  const cases = [
    ['listTasks', 'getTasks', [signal], { signal }, [{ id }]],
    ['submitTask', 'sendTask', [id, '합성 작업'], { body: { task: id, message: '합성 작업' } }, { id }, 202],
    ['listNotes', 'getNotes', [signal], { signal }, [{ id }]],
    ['createNote', 'createNote', [submission], { body: submission }, { id }, 201],
    ['updateNote', 'saveNote', [id, publication.memo], { ...input, body: { memo: publication.memo } }, { id }],
    ['deleteNote', 'deleteNote', [id], input, {}],
    ['getWorkshop', 'getWorkshop', [signal], { signal }, { available: true }],
    ['getWorkshopThread', 'getThread', [id, signal], { ...input, signal }, { noteId: id }],
    ['postWorkshopMessage', 'askColleagues', [id, '합성 의견', uuid, 'critic'],
      { ...input, body: { text: '합성 의견', requestId: uuid, role: 'critic' } }, { noteId: id }, 202],
    ['markWorkshopRead', 'markThreadRead', [id, [uuid]], { ...input, body: { messageIds: [uuid] } }, { unread: 0 }],
    ['updateWorkshopSettings', 'saveWorkshopSettings', [settings], { body: settings }, { ...settings, timezone: 'Asia/Seoul' }],
    ['openWorkshopScrum', 'openScrum', [uuid], { body: requestId }, null],
    ['saveWorkshopDecision', 'saveScrumDecision', [uuid, id, decision], { ...input, scrumId: uuid, body: decision }, { taskId: id }],
    ['retryWorkshopJob', 'retryWorkshopJob', [uuid, uuid], { jobId: uuid, body: requestId }, { jobId: uuid, status: 'queued' }, 202],
  ]
  for (const [kind, setCategory, publish, unpublish] of [
    ['tasks', 'setTaskCategory', 'publishTask', 'unpublishTask'],
    ['notes', 'setNoteCategory', 'publishNote', 'unpublishNote'],
  ]) {
    const source = { kind, id }
    cases.push(
      [setCategory, 'saveCategory', [source, category.category], { ...input, body: category }, { ...category, categorySource: 'manual' }],
      [publish, 'publish', [source, publication], { ...input, body: publication }, publicNote],
      [unpublish, 'unpublish', [source], input, {}],
    )
  }

  async function compare(frontend, sdk, data, httpStatus = 200) {
    requests = []
    payload = data
    status = httpStatus
    const actual = await frontend()
    const expected = await sdk()
    assert.equal(expected.ok, true)
    assert.equal(expected.response.status, httpStatus)
    assert.deepEqual(actual, expected.data)
    assert.equal(requests.length, 2)
    assert.deepEqual(requests[0], requests[1])
  }
  await compare(() => publicApi.getPublicNotes(signal), () => anonymous.listPublicNotes({ signal }), [publicNote])
  for (const [sdk, frontend, args, options, data, httpStatus] of cases) {
    await compare(() => workroom[frontend](access, ...args), () => admin[sdk]({ token, ...options }), data, httpStatus)
  }

  requests = []
  payload = {}
  status = 404
  await assert.rejects(workroom.saveNote(access, id, publication.memo), { status: 404 })
  const missing = await admin.updateNote({ ...input, body: { memo: publication.memo } })
  assert.equal(missing.ok, false)
  assert.equal(missing.response.status, 404)
  assert.equal(missing.response.bodyUsed, false)
  assert.deepEqual(requests[0], requests[1])
  assert.equal(requests.length, 2)
  status = 400
  await assert.rejects(workroom.deleteNote(access, id + 1n), { status: 400 })
  await assert.rejects(async () => admin.deleteNote({ token, id: id + 1n }), RangeError)
  assert.equal(requests.length, 3)
  assert.equal(requests[2].url, '/api/notes/' + (id + 1n))
  console.log('Compared all 21 frontend REST operations and verified missing and invalid ID behavior.')

  if (flag === '--live-public') {
    globalThis.fetch = originalFetch
    try {
      const origin = 'https://devhub-api.youngwon.me'
      assert.equal(publicApi.apiOrigin, origin)
      const result = await createDevhubPublicClient({ baseUrl: origin })
        .listPublicNotes({ signal: AbortSignal.timeout(10_000) })
      assert.ok(result.ok && result.response.status === 200)
      const hasPublicShape = notes => Array.isArray(notes) && notes.every(note =>
        typeof note.id === 'string' && typeof note.title === 'string' && typeof note.memo === 'string' &&
        typeof note.publishedAt === 'string' && (note.link === null || typeof note.link === 'string'))
      assert.ok(hasPublicShape(result.data))
      assert.ok(hasPublicShape(await publicApi.getPublicNotes(AbortSignal.timeout(10_000))))
      console.log('The frontend and SDK both read production public notes with the expected fields.')
    } catch {
      throw new Error('Production public read failed its status or shape check.')
    }
  }
} finally {
  globalThis.fetch = originalFetch
  await vite.close()
}
