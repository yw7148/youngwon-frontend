import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import handler from '../api/admin-ui.js'
import { adminUI } from '../server/admin-ui.js'

let gateway, origin, requestCount = 0
const privateBundle = new URL('../.private/admin.js', import.meta.url)

test('deployed handler loads without native TypeScript support', () => {
  const entry = new URL('../api/admin-ui.js', import.meta.url)
  execFileSync(process.execPath, ['--no-experimental-strip-types', '--input-type=module', '-e',
    'const { default: handler } = await import(process.argv[1]); if (typeof handler !== "function") process.exit(1)',
    entry.href,
  ])
})

before(async () => {
  gateway = createServer((req, res) => {
    requestCount++
    assert.equal(req.url, '/api/tasks')
    assert.equal(req.method, 'GET')
    const auth = req.headers.authorization
    if (auth === 'Bearer owner') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end('[{"content":"TEST_ONLY_PRIVATE_CONVERSATION"}]')
    } else if (auth === 'Bearer member') {
      res.writeHead(403).end()
    } else if (auth === 'Bearer redirect') {
      res.writeHead(302, { Location: '/login' }).end()
    } else if (auth === 'Bearer html') {
      res.writeHead(200, { 'Content-Type': 'text/html' }).end('login')
    } else {
      res.writeHead(401).end()
    }
  })
  await new Promise(resolve => gateway.listen(0, '127.0.0.1', resolve))
  origin = 'http://127.0.0.1:' + gateway.address().port
})
after(() => new Promise(resolve => gateway.close(resolve)))

test('anonymous and unsupported methods never contact Gateway', async () => {
  const previous = requestCount
  for (const [method, auth, status] of [
    ['GET', undefined, 401], ['GET', 'malformed', 401], ['POST', 'Bearer owner', 405],
  ]) {
    const response = await adminUI(method, auth, origin, privateBundle)
    assert.equal(response.status, status)
    assert.equal(response.body, '')
    assert.match(response.headers['Cache-Control'], /no-store/)
  }
  assert.equal(requestCount, previous)
})

test('ordinary and invalid sessions, redirects, HTML responses are denied', async () => {
  for (const [token, status] of [
    ['member', 403], ['expired', 401], ['redirect', 503], ['html', 503],
  ]) {
    const response = await adminUI('GET', 'Bearer ' + token, origin, privateBundle)
    assert.equal(response.status, status)
    assert.equal(response.body, '')
    assert.equal(response.headers['CDN-Cache-Control'], 'no-store')
  }
})

test('authorized owner receives only the private module, never conversation data', async () => {
  const response = await adminUI('GET', 'Bearer owner', origin, privateBundle)
  assert.equal(response.status, 200)
  assert.match(response.headers['Content-Type'], /javascript/)
  assert.match(response.headers['Cache-Control'], /private, no-store/)
  assert.equal(response.headers['Vary'], 'Authorization')
  assert.equal(response.failure, undefined)
  assert.match(response.body.toString(), /영원의 작업대/)
  assert.doesNotMatch(response.body.toString(), /TEST_ONLY_PRIVATE_CONVERSATION/)
})

test('authorization rejection and server failure do not release the private module', async () => {
  const unavailable = await adminUI('GET', 'Bearer owner', origin, new URL('../.private/missing.js', import.meta.url))
  assert.equal(unavailable.status, 503)
  assert.equal(unavailable.body, '')
  assert.equal(unavailable.failure, 'private-module-unavailable')
  assert.equal((await adminUI('GET', 'Bearer html', origin, privateBundle)).failure, 'gateway-unexpected-response')
  assert.equal((await adminUI('GET', 'Bearer redirect', origin, privateBundle)).failure, 'gateway-unreachable')
  assert.equal((await adminUI('GET', 'Bearer member', origin, privateBundle)).failure, undefined)
})

test('deployed handler finds its private bundle from the monorepo root', async () => {
  const previousCwd = process.cwd()
  const previousOrigin = process.env.VITE_DEVHUB_API_ORIGIN
  const headers = {}
  const response = {
    setHeader(name, value) { headers[name] = value },
    end(body) { this.body = body },
  }
  try {
    process.chdir(fileURLToPath(new URL('../../../', import.meta.url)))
    process.env.VITE_DEVHUB_API_ORIGIN = origin
    await handler({ method: 'GET', headers: { authorization: 'Bearer owner' } }, response)
    assert.equal(response.statusCode, 200)
    assert.match(headers['Content-Type'], /javascript/)
    assert.match(response.body.toString(), /영원의 작업대/)
    assert.doesNotMatch(response.body.toString(), /TEST_ONLY_PRIVATE_CONVERSATION/)
  } finally {
    process.chdir(previousCwd)
    if (previousOrigin === undefined) delete process.env.VITE_DEVHUB_API_ORIGIN
    else process.env.VITE_DEVHUB_API_ORIGIN = previousOrigin
  }
})

test('public build has no conversation bundle, private API routes or preload', async () => {
  const dist = new URL('../dist/', import.meta.url)
  for (const file of ['index.html', 'server-map.html']) {
    const html = await readFile(new URL(file, dist), 'utf8')
    assert.doesNotMatch(html, /modulepreload|admin\.js|영원의 작업대/)
  }
  const assets = await readdir(new URL('assets/', dist))
  for (const filename of assets) {
    const source = await readFile(new URL('assets/' + filename, dist), 'utf8')
    assert.doesNotMatch(source, /\/api\/(summary|tasks|notes|workshop)|영원의 작업대|선택한 대화|비공개 스크럼|TEST_ONLY_PRIVATE_CONVERSATION|Hermes (작업 시작|실행)/)
  }
})
