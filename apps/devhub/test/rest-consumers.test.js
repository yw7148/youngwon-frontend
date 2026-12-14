import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

let vite, publicApi, adminApi

before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    configFile: false,
    appType: 'custom',
    server: { middlewareMode: true, ws: false },
  })
  publicApi = await vite.ssrLoadModule('/src/public-api.ts')
  adminApi = await vite.ssrLoadModule('/private/api.ts')
})

after(async () => { await vite?.close() })

function requestPath(url) {
  return new URL(url, 'http://127.0.0.1').pathname
}

test('public notes use an anonymous abortable read and project display fields', async t => {
  const signal = new AbortController().signal
  const note = { id: 'synthetic', title: '합성 제목', memo: '합성 메모', publishedAt: '2026-01-01T00:00:00Z' }
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(requestPath(url), '/api/public/notes')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    assert.equal(options.signal, signal)
    assert.equal(new Headers(options.headers).has('authorization'), false)
    return Response.json([{ ...note, link: 'http://127.0.0.1/', unexpected: 'synthetic extra field' }])
  })

  assert.deepEqual(await publicApi.getPublicNotes(signal), [{ ...note, link: null }])
  assert.equal(fetch.mock.callCount(), 1)
})

test('public notes reject undocumented statuses and malformed lists', async t => {
  const signal = new AbortController().signal
  const response = Response.json({}, { status: 201 })
  const fetch = t.mock.method(globalThis, 'fetch', async () => response)
  const error = { message: '공개 메모를 불러오지 못했습니다.' }

  await assert.rejects(publicApi.getPublicNotes(signal), error)
  assert.equal(response.bodyUsed, false)
  fetch.mock.mockImplementation(async () => Response.json([], { status: 201 }))
  await assert.rejects(publicApi.getPublicNotes(signal), error)
  fetch.mock.mockImplementation(async () => Response.json({}))
  await assert.rejects(publicApi.getPublicNotes(signal), error)
})

test('administrator reads and writes preserve int64 task IDs', async t => {
  const signal = new AbortController().signal
  const access = { getToken: () => 'synthetic-owner', rejected: () => assert.fail('Unexpected authentication rejection') }
  const id = 9007199254740993n
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(requestPath(url), '/api/tasks')
    assert.equal(new Headers(options.headers).get('authorization'), 'Bearer synthetic-owner')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    if (options.method === 'GET') {
      assert.equal(options.signal, signal)
      return new Response('[{"id":9007199254740993,"state":"running","created":null},{"id":7,"state":"completed","created":null}]')
    }
    assert.equal(options.method, 'POST')
    assert.equal(new Headers(options.headers).get('content-type'), 'application/json')
    assert.equal(options.body, '{"task":9007199254740993,"message":"합성 후속 작업"}')
    return new Response('{"id":9007199254740993}', { status: 202 })
  })

  assert.deepEqual((await adminApi.getTasks(access, signal)).map(task => task.id), [id, 7])
  assert.deepEqual(await adminApi.sendTask(access, id, '합성 후속 작업'), { id })
  assert.equal(fetch.mock.callCount(), 2)
})

test('administrator errors keep the status, avoid replay, and ignore stale aborted rejections', async t => {
  const controller = new AbortController()
  const rejected = t.mock.fn()
  let status = 401
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
    if (signal) controller.abort()
    return new Response('synthetic upstream failure', { status })
  })
  const access = { getToken: () => 'synthetic-owner', rejected }

  await assert.rejects(adminApi.getTasks(access, controller.signal), { status: 401 })
  assert.equal(rejected.mock.callCount(), 0)

  status = 403
  await assert.rejects(adminApi.getTasks(access), { status: 403 })
  assert.deepEqual(rejected.mock.calls.map(call => call.arguments), [['synthetic-owner', 403]])

  status = 503
  await assert.rejects(adminApi.sendTask(access, null, '합성 새 작업'), {
    status: 503,
    message: '서버에 연결할 수 없습니다.',
  })
  assert.equal(fetch.mock.callCount(), 3)
  assert.equal(rejected.mock.callCount(), 1)

  await assert.rejects(adminApi.getTasks({ ...access, getToken: () => undefined }), { status: 401 })
  assert.equal(fetch.mock.callCount(), 3)
})

test('notes preserve idempotent deletion and distinguish missing and invalid update IDs', async t => {
  const maxId = 9223372036854775807n
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, { method }) => {
    const path = requestPath(url)
    requests.push({ path, method })
    if (path === '/api/notes/' + (maxId + 1n)) return Response.json({}, { status: 400 })
    assert.equal(path, '/api/notes/' + maxId)
    return Response.json({}, { status: method === 'DELETE' ? 200 : 404 })
  })
  const access = { getToken: () => 'synthetic-owner', rejected: () => assert.fail('Unexpected authentication rejection') }

  assert.deepEqual(await adminApi.deleteNote(access, maxId), {})
  assert.deepEqual(await adminApi.deleteNote(access, maxId), {})
  await assert.rejects(adminApi.saveNote(access, maxId, '합성 메모'), { status: 404 })
  await assert.rejects(adminApi.deleteNote(access, maxId + 1n), { status: 400 })
  assert.deepEqual(requests, [
    { path: '/api/notes/' + maxId, method: 'DELETE' },
    { path: '/api/notes/' + maxId, method: 'DELETE' },
    { path: '/api/notes/' + maxId, method: 'PUT' },
    { path: '/api/notes/' + (maxId + 1n), method: 'DELETE' },
  ])
})
