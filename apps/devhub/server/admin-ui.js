import { readFile } from 'node:fs/promises'
import { listTasks } from '../src/generated/tasks-read.ts'

const noStore = {
  'Cache-Control': 'private, no-store, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'Vary': 'Authorization',
  'X-Content-Type-Options': 'nosniff',
}

// The existing Gateway owns token validation and owner authorization.
// Never infer roles from decoded browser claims, accept a client-selected
// Gateway, return the task response, or follow upstream redirects.
export async function adminUI(method, authorization, apiOrigin, bundlePath) {
  const result = (status, body = '', type = 'text/plain; charset=utf-8', failure = undefined) => ({
    status, body, failure, headers: { ...noStore, 'Content-Type': type },
  })
  if (method !== 'GET') return result(405)
  if (typeof authorization !== 'string' || !/^Bearer [^\s,]+$/.test(authorization)) return result(401)
  let response
  try {
    response = await fetch(new URL(listTasks.path, apiOrigin), {
      method: listTasks.method,
      headers: { Authorization: authorization, 'Cache-Control': 'no-store' },
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(10_000),
    })
    await response.body?.cancel()
  } catch {
    return result(503, '', undefined, 'gateway-unreachable')
  }
  if (response.status === 401 || response.status === 403) return result(response.status)
  if (response.status !== 200 || !response.headers.get('content-type')?.includes('application/json')) {
    return result(503, '', undefined, 'gateway-unexpected-response')
  }
  try {
    const code = await readFile(bundlePath)
    return result(200, code, 'text/javascript; charset=utf-8')
  } catch {
    return result(503, '', undefined, 'private-module-unavailable')
  }
}
