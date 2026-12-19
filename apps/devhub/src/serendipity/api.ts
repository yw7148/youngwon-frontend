import { comboKey, readFeeds, readSavedWord, type Keyword, type Trio } from './keywords'
import { archiveModel, isTimestamp, preparationModel, type EditorialBatch } from './prepared-format.js'

const gateway = import.meta.env.VITE_DEVHUB_SERENDIPITY_GATEWAY_ORIGIN
  || import.meta.env.VITE_DEVHUB_API_ORIGIN
  || 'https://devhub-api.youngwon.me'
const generationSetting = import.meta.env.VITE_DEVHUB_SERENDIPITY_GENERATION_ENABLED
const loopbackGateway = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/?$/.test(gateway)
export const ideaGenerationEnabled = generationSetting === 'true'
  || (!generationSetting && import.meta.env.DEV && loopbackGateway)
export const ideaUnavailableMessage = '이 조합에는 아이디어가 없어요. 고정을 풀고 다시 섞거나 보관함을 열어 보세요.'

export type Idea = {
  title: string; description: string; model?: string; origin?: 'archive' | 'local' | 'editorial'
  batch?: EditorialBatch; generatedAt?: string; edited?: true; sources?: Keyword[]
}

export class IdeaRequestError extends Error {
  constructor(
    message: string,
    readonly retryAt = 0,
    readonly retryable = true,
    readonly kind?: 'cookie' | 'rate-limit' | 'disabled',
  ) {
    super(message)
  }
}

export function readIdea(input: unknown, fromShelf = false): Idea | null {
  if (!input || typeof input !== 'object' || !('title' in input) || !('description' in input)) return null
  const { title, description } = input
  if (typeof title !== 'string' || !title.trim() || title.length > 100
    || typeof description !== 'string' || !description.trim() || description.length > 500
    || !/[가-힣]/.test(title) || !/[가-힣]/.test(description)) return null
  const idea: Idea = { title: title.trim(), description: description.trim() }
  if (fromShelf && 'origin' in input && input.origin === 'editorial'
    && 'batch' in input && (input.batch === 'a' || input.batch === 'b')) {
    return { ...idea, origin: 'editorial', batch: input.batch }
  }
  const model = 'model' in input ? input.model : undefined
  if (typeof model !== 'string' || !model.trim() || model.length > 120) return null
  idea.model = model.trim()
  if (fromShelf && 'sources' in input && Array.isArray(input.sources)) {
    const sources = input.sources.slice(0, 3).map(readSavedWord).filter((word): word is Keyword => Boolean(word?.source))
    if (sources.length) idea.sources = sources
  }
  if (fromShelf && 'origin' in input) {
    if (input.origin === 'archive' && model === archiveModel) return { ...idea, origin: 'archive' }
    if (input.origin === 'local' && model === preparationModel && 'generatedAt' in input && isTimestamp(input.generatedAt)) {
      return { ...idea, origin: 'local', generatedAt: input.generatedAt, ...('edited' in input && input.edited === true && { edited: true }) }
    }
  }
  return idea
}

export async function getTrends(signal: AbortSignal) {
  const response = await fetch('/api/serendipity-trends', { credentials: 'omit', signal })
  if (!response.ok) throw Error('trends unavailable')
  return readFeeds(await response.json())
}

const results = new Map<string, Idea>()
type PendingIdea = { controller: AbortController; promise: Promise<Idea>; subscribers: number }
const pending = new Map<string, PendingIdea>()
const retryStorageKey = 'devhub.serendipity.retry-at.v1'
const retryListeners = new Set<() => void>()
let retryAt = readRetryAt()

function readRetryAt() {
  try {
    const stored = Number(sessionStorage.getItem(retryStorageKey))
    return Number.isSafeInteger(stored) && stored > 0 && stored <= 8.64e15 ? stored : 0
  } catch { return 0 }
}

export function getIdeaRetryAt() {
  return retryAt
}

export function subscribeIdeaRetry(listener: () => void) {
  retryListeners.add(listener)
  return () => { retryListeners.delete(listener) }
}

function retryDeadline(header: string | null, now: number) {
  if (header && /^\d+$/.test(header)) {
    return Math.min(8.64e15, now + Number(header) * 1000)
  }
  const date = header ? Date.parse(header) : NaN
  return Number.isFinite(date) ? Math.max(now, date) : 0
}

function rememberRetry(deadline: number) {
  if (deadline <= retryAt) return
  retryAt = deadline
  try { sessionStorage.setItem(retryStorageKey, String(deadline)) } catch { /* Keep the deadline in this page. */ }
  retryListeners.forEach(listener => listener())
}

function limited() {
  return new IdeaRequestError('새 아이디어 생성이 잠시 제한됐어요.', retryAt >= Date.now() ? retryAt : 0, true, 'rate-limit')
}

function unavailable() {
  return new IdeaRequestError(ideaUnavailableMessage, 0, false, 'disabled')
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
      credentials: 'include',
      redirect: 'error',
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
    rememberRetry(retryDeadline(response.headers.get('Retry-After'), Date.now()))
    throw limited()
  }
  if (response.status === 428) {
    throw new IdeaRequestError('익명으로 새 아이디어를 만들려면 서비스 쿠키를 먼저 확인해요. 쿠키를 허용한 상태에서 생성을 계속해 주세요.', 0, true, 'cookie')
  }
  if (response.status === 401 || response.status === 404 || response.status === 405) throw unavailable()
  if (response.status === 503) {
    const body = await response.json().catch(() => null)
    requestSignal.throwIfAborted()
    if (body?.code === 'serendipity_disabled') throw unavailable()
    throw Error('지금은 아이디어를 완성하지 못했어요.')
  }
  if (response.status === 400) throw new IdeaRequestError('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.', 0, false)
  if (!response.ok) throw Error('아이디어 생성 서버에 연결하지 못했어요.')
  const idea = readIdea(await response.json().catch(() => null))
  requestSignal.throwIfAborted()
  if (!idea) throw Error('아이디어 응답을 확인하지 못했어요.')
  const sources = words.filter(word => word.source)
  if (sources.length) idea.sources = sources
  return idea
}

export async function makeIdea(words: Trio, signal: AbortSignal, allowDuringCooldown = false): Promise<Idea> {
  signal.throwIfAborted()
  const key = comboKey(words)
  const cached = results.get(key)
  if (cached) return cached
  if (!ideaGenerationEnabled) throw unavailable()

  let request = pending.get(key)
  if (!request) {
    // A first explicit selection may seek a server cache hit. The Gateway and
    // DevHub still decide whether a cache miss can start inference.
    if (!allowDuringCooldown && Date.now() < retryAt) throw limited()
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
