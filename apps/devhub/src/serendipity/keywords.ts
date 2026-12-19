import groups from './words.json'
import { safeFeedText, validKeyword } from './keyword-policy.js'
import { directTerms, isTimestamp, publicWork } from './prepared-format.js'

export const feedInfo = {
  github: { label: 'GitHub Trending', url: 'https://github.com/trending' },
  geeknews: { label: 'GeekNews', url: 'https://news.hada.io/rss' },
} as const

export type FeedId = keyof typeof feedInfo
export type Keyword = {
  label: string
  category: string
  icon: string
  kind: 'general' | 'trend' | 'work'
  source?: { feed?: FeedId; title: string; url: string; observedAt?: string }
}

export type Feed = {
  id: FeedId
  status: 'fresh' | 'stale' | 'unavailable'
  updatedAt: string | null
  words: Keyword[]
}

export type Trio<T = Keyword> = [T, T, T]

export const categories = groups.map(group => group.category)
const wordsByCategory: Keyword[][] = groups.map(({ category, icon, entries }) =>
  entries.map(label => ({ label, category, icon, kind: 'general' })))
export const generalWords = wordsByCategory.flat()
export const selectableWords: Keyword[] = [...generalWords, ...directTerms.map(word => ({ ...word, kind: 'general' as const }))]
const generalByLabel = new Map(selectableWords.map(word => [word.label.toLowerCase(), word]))

export const workWords: Keyword[] = publicWork.map(({ label, icon, title, url }) => ({
  label, icon, kind: 'work', category: '공개 작업', source: { title, url },
}))

export function sameWord(a: Keyword, b: Keyword) {
  return a.label.toLowerCase() === b.label.toLowerCase()
}

export function sameWordSource(a: Keyword, b: Keyword) {
  return sameWord(a, b) && a.source?.feed === b.source?.feed && a.source?.url === b.source?.url
    && a.source?.title === b.source?.title && a.source?.observedAt === b.source?.observedAt
}

export function canReplace(words: Trio, index: number, next: Keyword) {
  return !sameWordSource(words[index], next) && !words.some((word, slot) => slot !== index && sameWord(word, next))
}

export function comboKey(words: Trio) {
  return words.map(word => word.label.toLowerCase()).sort().join('/')
}

function random<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)]
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}

function trendWord(id: FeedId, label: unknown, title: unknown, url: unknown, observedAt: unknown): Keyword | null {
  if (!validKeyword(label) || typeof title !== 'string' || !title.trim() || title.length > 180 || typeof url !== 'string'
    || !safeFeedText(title)) return null
  const validUrl = id === 'github'
    ? /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/.test(url)
    : /^https:\/\/news\.hada\.io\/topic\?id=\d{1,12}$/.test(url)
  return validUrl && safeFeedText(url) ? {
    label, icon: id === 'github' ? 'star' : 'book', kind: 'trend',
    category: feedInfo[id].label, source: { feed: id, title, url, ...(isTimestamp(observedAt) && { observedAt }) },
  } : null
}

export function emptyFeed(id: FeedId): Feed {
  return { id, status: 'unavailable', updatedAt: null, words: [] }
}

export function readFeeds(input: unknown): Feed[] {
  const sources = isRecord(input) && Array.isArray(input.sources) ? input.sources : []
  return (Object.keys(feedInfo) as FeedId[]).map(id => {
    const source: unknown = sources.find(value => isRecord(value) && value.id === id)
    if (!isRecord(source) || (source.status !== 'fresh' && source.status !== 'stale')
      || typeof source.updatedAt !== 'string' || !Number.isFinite(Date.parse(source.updatedAt))
      || !Array.isArray(source.entries)) return emptyFeed(id)
    const words: Keyword[] = []
    for (const value of source.entries.slice(0, 18)) {
      if (!isRecord(value)) continue
      const word = trendWord(id, value.keyword, value.title, value.url, new Date(source.updatedAt).toISOString())
      if (word && !words.some(other => sameWord(other, word))) words.push(word)
    }
    return words.length ? { id, status: source.status, updatedAt: source.updatedAt, words } : emptyFeed(id)
  })
}

export function readSavedWord(input: unknown): Keyword | null {
  if (!isRecord(input) || !validKeyword(input.label)) return null
  if (input.kind === 'general') return generalByLabel.get(input.label.toLowerCase()) ?? null
  if (input.kind === 'work') return workWords.find(word => word.label === input.label) ?? null
  if (input.kind === 'trend' && isRecord(input.source) && (input.source.feed === 'github' || input.source.feed === 'geeknews')) {
    return trendWord(input.source.feed, input.label, input.source.title, input.source.url, input.source.observedAt)
  }
  return null
}

function drawGeneral(excluded: Keyword[], recent: Keyword[], avoidedCategories: Set<string>): Keyword {
  const excludedLabels = new Set(excluded.map(word => word.label.toLowerCase()))
  const recentLabels = new Set(recent.map(word => word.label.toLowerCase()))
  const available = wordsByCategory.map(group => group.filter(word => !excludedLabels.has(word.label.toLowerCase())))
    .filter(group => group.length)
  const newCategory = available.filter(group => !avoidedCategories.has(group[0].category))
  const pool = newCategory.length ? newCategory : available
  const fresh = pool.map(group => group.filter(word => !recentLabels.has(word.label.toLowerCase())))
    .filter(group => group.length)
  return random(random(fresh.length ? fresh : pool))
}

export function autoTrio(words: Trio, locks: Trio<boolean>, recent: Trio[], feeds: Feed[], round: number): Trio {
  const next = [...words] as Trio
  const picked = words.filter((_, index) => locks[index])
  const recentWords = recent.flat()
  const recentCategories = new Set(recent.slice(-5).flat().map(word => word.category))
  const slots = [0, 1, 2].filter(index => !locks[index])
  if (round % 2 === 1 && !picked.some(word => word.kind === 'trend') && slots.length) {
    const trends = feeds.flatMap(feed => feed.words.filter(word => !words.some(other => sameWord(word, other))
      && !recentWords.some(other => sameWord(word, other))))
    if (trends.length) {
      const preferred = trends.filter(word => word.source?.feed === (round % 4 === 1 ? 'geeknews' : 'github'))
      const word = random(preferred.length ? preferred : trends)
      next[slots.splice(Math.floor(Math.random() * slots.length), 1)[0]] = word
      picked.push(word)
    }
  }
  for (const index of slots) {
    const usedCategories = new Set([...recentCategories, ...picked.map(word => word.category)])
    const word = drawGeneral([...words, ...picked], recentWords, usedCategories)
    next[index] = word
    picked.push(word)
  }
  return next
}

export function generalCloud(words: Trio, previous: Keyword[] = []): Keyword[] {
  const cloud: Keyword[] = []
  for (let index = 0; index < 13; index++) {
    cloud.push(drawGeneral([...words, ...cloud], previous, new Set([...words, ...cloud].map(word => word.category))))
  }
  return cloud
}

export function cloudWithSources(general: Keyword[], words: Trio, feeds: Feed[], round: number) {
  const used = new Set(words.map(word => word.label.toLowerCase()))
  const candidates = [feeds[0]?.words ?? [], feeds[1]?.words ?? [], workWords]
  const preferred = candidates.map(entries => {
    const available = entries.filter(word => !used.has(word.label.toLowerCase()))
    if (!available.length) return null
    const word = available[round % available.length]
    used.add(word.label.toLowerCase())
    return word
  })
  const ordinary = general.filter(word => {
    const label = word.label.toLowerCase()
    if (used.has(label)) return false
    used.add(label)
    return true
  })
  return Array.from({ length: general.length }, (_, index) => preferred[index] ?? ordinary.shift())
    .filter((word): word is Keyword => Boolean(word))
}
