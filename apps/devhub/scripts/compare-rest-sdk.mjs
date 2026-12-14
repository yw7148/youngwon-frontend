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
const { createDevhubPublicClient, DevhubProtocolError } = await import(pathToFileURL(resolve(installedPackage, 'dist/index.js')))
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
let requests = [], payload, status = 200, waitForAbort = false
const fetch = async (url, init) => {
  const request = url instanceof Request ? url : new Request(new URL(url, baseUrl), init)
  const authorization = request.headers.get('Authorization')
  requests.push({
    url: new URL(request.url).pathname, method: request.method, cache: request.cache, redirect: request.redirect,
    credentials: request.credentials, referrerPolicy: authorization ? request.referrerPolicy : undefined,
    authorization, contentType: request.headers.get('Content-Type'),
    body: request.body ? parse(await request.text(), null, {
      parseNumber: text => /^-?\d+$/.test(text) && !Number.isSafeInteger(Number(text)) ? BigInt(text) : Number(text),
    }) : null,
  })
  if (waitForAbort) {
    request.signal.throwIfAborted()
    return new Promise((_, reject) => {
      request.signal.addEventListener('abort', () => reject(request.signal.reason), { once: true })
    })
  }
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
  const updatedSettings = { ...settings, timezone: 'Asia/Seoul' }
  const submission = { ...requestId, memo: publication.memo, mode: 'discuss', roles: ['critic'] }
  const decision = { ...requestId, action: 'start', text: '합성 결정', task: id }
  const category = { category: 'design' }
  const classification = { title: '합성 항목', category: null, categorySource: null }
  const time = '2026-01-01T00:00:00Z'
  const task = { id, ...classification, state: 'running', created: time }
  const note = { id, ...classification, mode: 'discuss', memo: publication.memo, createdAt: time, updatedAt: time }
  const unread = { unread: 0, unreadAuthors: [], firstUnreadMessageId: null, unreadMessageIds: [] }
  const thread = { ...unread, noteId: id, status: 'idle', jobId: null, messages: [] }
  const cases = [
    ['listTasks', 'getTasks', [signal], { signal }, [task]],
    ['submitTask', 'sendTask', [id, '합성 작업'], { body: { task: id, message: '합성 작업' } }, { id }, 202],
    ['listNotes', 'getNotes', [signal], { signal }, [note]],
    ['createNote', 'createNote', [submission], { body: submission }, note, 201],
    ['updateNote', 'saveNote', [id, publication.memo], { ...input, body: { memo: publication.memo } }, note],
    ['deleteNote', 'deleteNote', [id], input, {}],
    ['getWorkshop', 'getWorkshop', [signal], { signal },
      { available: true, settings: updatedSettings, inbox: [], scrums: [], activity: {} }],
    ['getWorkshopThread', 'getThread', [id, signal], { ...input, signal }, thread],
    ['postWorkshopMessage', 'askColleagues', [id, '합성 의견', uuid, 'critic'],
      { ...input, body: { text: '합성 의견', requestId: uuid, role: 'critic' } }, thread, 202],
    ['markWorkshopRead', 'markThreadRead', [id, [uuid]], { ...input, body: { messageIds: [uuid] } }, unread],
    ['updateWorkshopSettings', 'saveWorkshopSettings', [settings], { body: settings }, updatedSettings],
    ['openWorkshopScrum', 'openScrum', [uuid], { body: requestId }, null],
    ['saveWorkshopDecision', 'saveScrumDecision', [uuid, id, decision], { ...input, scrumId: uuid, body: decision },
      { action: decision.action, text: decision.text, taskId: id, createdAt: time }],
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

  for (const [frontend, sdk, frontendError] of [
    [() => publicApi.getPublicNotes(signal), () => anonymous.listPublicNotes({ signal }),
      () => ({ message: '공개 메모를 불러오지 못했습니다.' })],
    [() => workroom.getTasks(access, signal), () => admin.listTasks({ token, signal }),
      httpStatus => ({ status: httpStatus })],
  ]) {
    for (const [httpStatus, reason] of [[201, 'unexpected-status'], [200, 'invalid-body']]) {
      requests = []
      payload = {}
      status = httpStatus
      await assert.rejects(frontend(), frontendError(httpStatus))
      await assert.rejects(sdk(), error => {
        assert.ok(error instanceof DevhubProtocolError)
        assert.equal(error.reason, reason)
        assert.equal(error.response.status, httpStatus)
        assert.equal(error.response.bodyUsed, false)
        return true
      })
      assert.equal(requests.length, 2)
      assert.deepEqual(requests[0], requests[1])
    }
  }

  requests = []
  const impreciseId = Number(9007199254740993n)
  await assert.rejects(workroom.deleteNote(access, impreciseId), RangeError)
  await assert.rejects(async () => admin.deleteNote({ token, id: impreciseId }), RangeError)
  await assert.rejects(workroom.sendTask(access, impreciseId, '합성 작업'), RangeError)
  await assert.rejects(async () => admin.submitTask({ token, body: { task: impreciseId, message: '합성 작업' } }), RangeError)
  assert.equal(requests.length, 0)

  waitForAbort = true
  for (const read of [
    signal => workroom.getTasks(access, signal),
    signal => admin.listTasks({ token, signal }),
  ]) {
    const controller = new AbortController()
    const pending = read(controller.signal)
    controller.abort()
    await assert.rejects(pending, { name: 'AbortError' })
  }
  waitForAbort = false
  assert.equal(requests.length, 2)
  assert.deepEqual(requests[0], requests[1])

  for (const httpStatus of [401, 403, 503]) {
    requests = []
    payload = 'synthetic raw error'
    status = httpStatus
    const rejections = []
    await assert.rejects(workroom.getTasks({ ...access, rejected: (token, status) => rejections.push({ token, status }) }, signal),
      { status: httpStatus })
    const result = await admin.listTasks({ token, signal })
    assert.equal(result.ok, false)
    assert.equal(result.response.status, httpStatus)
    assert.equal(result.response.bodyUsed, false)
    assert.equal(await result.response.json(), payload)
    assert.deepEqual(rejections, httpStatus === 503 ? [] : [{ token, status: httpStatus }])
    assert.equal(requests.length, 2)
    assert.deepEqual(requests[0], requests[1])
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
  console.log('Compared all 21 frontend REST operations, protocol errors, raw HTTP errors, and invalid IDs.')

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
