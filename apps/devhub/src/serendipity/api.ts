import { comboKey, readFeeds, type Trio } from './keywords'

const gateway = import.meta.env.VITE_DEVHUB_SERENDIPITY_GATEWAY_ORIGIN
  || import.meta.env.VITE_DEVHUB_API_ORIGIN
  || 'https://devhub-api.youngwon.me'

export type Idea = { title: string; description: string; model: string }

export class IdeaRequestError extends Error {
  constructor(message: string, readonly retryAt = 0, readonly retryable = true) {
    super(message)
  }
}

export function readIdea(input: unknown): Idea | null {
  if (!input || typeof input !== 'object' || !('title' in input) || !('description' in input) || !('model' in input)) return null
  const { title, description, model } = input
  if (typeof title !== 'string' || !title.trim() || title.length > 100
    || typeof description !== 'string' || !description.trim() || description.length > 500
    || typeof model !== 'string' || !model.trim() || model.length > 120
    || !/[가-힣]/.test(title) || !/[가-힣]/.test(description)) return null
  return { title: title.trim(), description: description.trim(), model: model.trim() }
}

export async function getTrends(signal: AbortSignal) {
  const response = await fetch('/api/serendipity-trends', { credentials: 'omit', signal })
  if (!response.ok) throw Error('trends unavailable')
  return readFeeds(await response.json())
}

const results = new Map<string, Idea>()
type PendingIdea = { controller: AbortController; promise: Promise<Idea>; subscribers: number }
const pending = new Map<string, PendingIdea>()
let retryAt = 0

function retryDeadline(header: string | null, now: number) {
  if (header && /^\d+$/.test(header)) {
    return Math.min(8.64e15, now + Number(header) * 1000)
  }
  const date = header ? Date.parse(header) : NaN
  return Number.isFinite(date) ? Math.max(now, date) : now + 3000
}

function limited() {
  return new IdeaRequestError('요청이 몰렸어요.', retryAt)
}

export function cachedIdea(words: Trio) {
  return results.get(comboKey(words))
}

async function requestIdea(words: Trio, signal: AbortSignal) {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(35_000)])
  let response
  try {
    response = await fetch(new URL('/api/devhub/lab/serendipity/ideas', gateway), {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords: words.map(word => word.label) }),
      signal: requestSignal,
    })
  } catch {
    signal.throwIfAborted()
    throw Error('아이디어 생성 서버에 연결하지 못했어요.')
  }
  requestSignal.throwIfAborted()
  if (response.status === 429) {
    // The public response does not distinguish a busy model from a request quota.
    retryAt = Math.max(retryAt, retryDeadline(response.headers.get('Retry-After'), Date.now()))
    throw limited()
  }
  if (response.status === 503) throw Error('지금은 아이디어를 완성하지 못했어요.')
  if (response.status === 400) throw new IdeaRequestError('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.', 0, false)
  if (!response.ok) throw Error('아이디어 생성 서버에 연결하지 못했어요.')
  const idea = readIdea(await response.json())
  requestSignal.throwIfAborted()
  if (!idea) throw Error('아이디어 응답을 확인하지 못했어요.')
  return idea
}

export async function makeIdea(words: Trio, signal: AbortSignal): Promise<Idea> {
  signal.throwIfAborted()
  const key = comboKey(words)
  const cached = results.get(key)
  if (cached) return cached

  let request = pending.get(key)
  if (!request) {
    if (Date.now() < retryAt) throw limited()
    const controller = new AbortController()
    const promise = requestIdea(words, controller.signal).then(idea => {
      controller.signal.throwIfAborted()
      results.set(key, idea)
      if (results.size > 128) results.delete(results.keys().next().value!)
      return idea
    }).finally(() => {
      if (pending.get(key)?.controller === controller) pending.delete(key)
    })
    request = { controller, promise, subscribers: 0 }
    pending.set(key, request)
  }

  // Each selection owns its subscription. An orphaned fetch closes immediately,
  // allowing the server to free its model slot without waiting for the old idea.
  const shared = request
  shared.subscribers++
  return new Promise((resolve, reject) => {
    function release() {
      signal.removeEventListener('abort', cancel)
      if (--shared.subscribers === 0 && pending.get(key) === shared) {
        pending.delete(key)
        shared.controller.abort()
      }
    }
    function cancel() {
      release()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    shared.promise.then(
      idea => { if (!signal.aborted) { release(); resolve(idea) } },
      error => { if (!signal.aborted) { release(); reject(error) } },
    )
  })
}
