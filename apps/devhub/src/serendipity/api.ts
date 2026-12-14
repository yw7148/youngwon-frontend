import { comboKey, readFeeds, type Trio } from './keywords'

const gateway = import.meta.env.VITE_DEVHUB_SERENDIPITY_GATEWAY_ORIGIN
  || import.meta.env.VITE_DEVHUB_API_ORIGIN
  || 'https://devhub-api.youngwon.me'

export type Idea = { title: string; description: string; model: string }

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
let pending: { key: string; promise: Promise<Idea> } | undefined

export function cachedIdea(words: Trio) {
  return results.get(comboKey(words))
}

function requestIdea(words: Trio) {
  return fetch(new URL('/api/devhub/lab/serendipity/ideas', gateway), {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keywords: words.map(word => word.label) }),
    signal: AbortSignal.timeout(35_000),
  }).then(async response => {
    if (response.status === 429) throw Error('요청이 몰렸어요. 잠시 후 다시 시도해 주세요.')
    if (response.status === 400) throw Error('이 조합을 처리하지 못했어요. 단어를 바꿔 다시 시도해 주세요.')
    if (!response.ok) throw Error('아이디어 생성 서버에 연결하지 못했어요.')
    const idea = readIdea(await response.json())
    if (!idea) throw Error('아이디어 응답을 확인하지 못했어요.')
    return idea
  }, () => { throw Error('아이디어 생성 서버에 연결하지 못했어요.') })
}

// Keep one request active per tab. Superseded selections can still populate the
// cache for undo, while aborted waiters never queue additional model calls.
export async function makeIdea(words: Trio, signal: AbortSignal): Promise<Idea> {
  const key = comboKey(words)
  while (pending && pending.key !== key) {
    await pending.promise.catch(() => {})
    signal.throwIfAborted()
  }
  signal.throwIfAborted()
  const cached = results.get(key)
  if (cached) return cached
  pending ??= {
    key,
    promise: requestIdea(words).then(idea => {
      results.set(key, idea)
      if (results.size > 128) results.delete(results.keys().next().value!)
      return idea
    }).finally(() => { pending = undefined }),
  }
  return pending.promise
}
