import type { Idea } from './api'
import { comboKey, readSavedWord, type Trio } from './keywords'
import { archiveModel, validatePrepared } from './prepared-format.js'
import data from './prepared-ideas.json'
import { createRecommendationDeck, type RecommendationProgress } from './recommendation.js'

const historyKey = 'devhub.serendipity.prepared.v3'
const previousKey = 'devhub.serendipity.prepared.v2'
const legacyKey = 'devhub.serendipity.prepared.v1'
const cards = validatePrepared(data).map(entry => {
  const words = entry.words.map(word => typeof word === 'string'
    ? readSavedWord({ label: word, kind: 'general' })
    : readSavedWord({ label: word.label, kind: 'trend', source: word }))
  if (words.some(word => !word)) throw Error('Invalid prepared keyword')
  const trio = words as Trio
  const sources = trio.filter(word => word.source)
  const { title, description, origin } = entry
  const idea: Idea = { title, description, origin }
  if (origin === 'archive') idea.model = archiveModel
  if (origin === 'editorial') idea.batch = entry.batch
  if (origin === 'local') Object.assign(idea, { model: entry.model, generatedAt: entry.generatedAt, edited: entry.edited, sources })
  return { words: trio, idea }
})
export type PreparedCard = typeof cards[number]
const byKey = new Map(cards.map(card => [comboKey(card.words), card]))

export function preparedIdea(words: Trio) {
  return byKey.get(comboKey(words))?.idea
}

const recommendations = createRecommendationDeck(cards.map(({ words, idea }) => ({
  key: comboKey(words), words: words.map(word => word.label.toLowerCase()),
  categories: words.map(word => word.category), title: idea.title, description: idea.description,
})))
type SharedHistory = { raw: string | null; progress: RecommendationProgress }
type Recovery = SharedHistory & { visits: string[] }
type TabHistory = { progress: RecommendationProgress; recovery?: Recovery }
let memory: TabHistory | undefined
let lastShared: SharedHistory | undefined

function readProgress(value: unknown) {
  if (value && typeof value === 'object' && 'seen' in value && Array.isArray(value.seen)) return recommendations.read(value)
}

function earlierHistory() {
  for (const storage of ['localStorage', 'sessionStorage'] as const) {
    try {
      const previous = readProgress(JSON.parse(window[storage].getItem(previousKey) ?? 'null'))
      if (previous) return previous
    } catch { /* Read the remaining legacy stores. */ }
  }
  try {
    const recent: unknown = JSON.parse(sessionStorage.getItem(legacyKey) ?? '[]')
    return recommendations.read({ seen: recent, recent })
  } catch { return recommendations.read(null) }
}

function readShared(): SharedHistory | undefined {
  try {
    const raw = localStorage.getItem(historyKey)
    if (raw === null) return { raw, progress: earlierHistory() }
    const progress = readProgress(JSON.parse(raw))
    if (progress) return { raw, progress }
  } catch { /* An unreadable snapshot cannot be safely replaced. */ }
}

function readTab(): TabHistory | undefined {
  if (memory) return memory
  try {
    const value = JSON.parse(sessionStorage.getItem(historyKey) ?? 'null')
    const progress = readProgress(value)
    if (!progress) return
    const pending = value.recovery
    const base = readProgress(pending?.progress)
    const recovery = base && (pending.raw === null || typeof pending.raw === 'string')
      ? { raw: pending.raw as string | null, progress: base, visits: recommendations.read({ seen: pending.visits }).seen }
      : undefined
    return { progress, recovery }
  } catch { /* The active page can still continue in memory. */ }
}

function recover(shared: SharedHistory, tab?: TabHistory) {
  const { raw, progress } = shared
  const recovery = tab?.recovery
  if (!tab || !recovery) return progress
  if (recovery.raw === raw) return tab.progress
  const base = recovery.progress
  if (raw === null || base.cycle !== progress.cycle || base.revision > progress.revision) return progress
  const seen = new Set(progress.seen)
  if (!base.seen.every(key => seen.has(key))) return progress
  // Keep the shared ordering, and add only visits missing from this cycle.
  const unseen = recovery.visits.filter(key => !seen.has(key))
  return { ...progress, seen: [...progress.seen, ...unseen], revision: progress.revision + unseen.length }
}

function retainVisits(shared: SharedHistory, previous: RecommendationProgress, next: RecommendationProgress, tab?: TabHistory): Recovery {
  const baseline = new Set(shared.progress.seen)
  // A transition into a later cycle means every card in the anchored cycle was seen.
  const visits = next.cycle === shared.progress.cycle ? next.seen
    : previous.cycle === shared.progress.cycle ? [...byKey.keys()] : tab?.recovery?.visits ?? []
  return { ...shared, visits: visits.filter(key => !baseline.has(key)) }
}

type RecommendationChange<T> = { progress: RecommendationProgress; value: T }

async function transact<T>(
  signal: AbortSignal,
  change: (history: RecommendationProgress, tabLast?: string) => RecommendationChange<T>,
  show: (value: T) => void,
) {
  function apply(sharedAllowed: boolean) {
    if (signal.aborted) return
    const shared = readShared()
    const tab = readTab()
    const tabLast = tab?.progress.recent.at(-1)
    if (sharedAllowed && shared) {
      const previous = recover(shared, tab)
      const next = change(previous, tabLast)
      const raw = JSON.stringify(next.progress)
      let stored = false
      try {
        localStorage.setItem(historyKey, raw)
        stored = true
      } catch { /* Fall back to a per-tab history. */ }
      if (stored) {
        // The caller commits the rendered card synchronously in this lock.
        try { show(next.value) }
        catch (error) {
          try {
            if (shared.raw === null) localStorage.removeItem(historyKey)
            else localStorage.setItem(historyKey, shared.raw)
          } catch { /* Storage permissions may have changed. */ }
          throw error
        }
        lastShared = { raw, progress: next.progress }
        memory = undefined
        try { sessionStorage.removeItem(historyKey) } catch { /* Reconciliation is idempotent. */ }
        return
      }
      showInTab(next, retainVisits(shared, previous, next.progress, tab))
    } else {
      const anchor = tab?.recovery ?? lastShared
      const previous = tab?.progress ?? shared?.progress ?? anchor?.progress ?? earlierHistory()
      const next = change(previous, tabLast)
      showInTab(next, anchor && retainVisits(anchor, previous, next.progress, tab))
    }
  }

  function showInTab(next: RecommendationChange<T>, recovery?: Recovery) {
    show(next.value)
    memory = { progress: next.progress, recovery }
    try { sessionStorage.setItem(historyKey, JSON.stringify({ ...next.progress, recovery })) }
    catch { /* Continue in memory when storage is disabled. */ }
  }

  let acquired = false
  try {
    const locks = navigator.locks
    if (locks) {
      await locks.request(historyKey, { signal }, () => {
        acquired = true
        apply(true)
      })
      return
    }
  } catch (error) {
    if (signal.aborted) return
    if (acquired) throw error
  }
  // A browser without Web Locks must not overwrite another tab's history.
  await Promise.resolve()
  apply(false)
}

export function showNextPrepared(current: Trio | undefined, signal: AbortSignal, show: (card: PreparedCard) => void) {
  return transact(signal, (previous, tabLast) => {
    // Avoid the last tab-local card on reload, but never skip the shared cycle's final unseen card.
    const lastUnseen = tabLast && previous.seen.length === byKey.size - 1 && !previous.seen.includes(tabLast)
    const visible = current ? comboKey(current) : lastUnseen ? undefined : tabLast
    const next = recommendations.draw(previous, visible)
    return { progress: next.progress, value: byKey.get(next.key)! }
  }, show)
}

export function showVisitedPrepared(words: Trio, signal: AbortSignal, show: () => void) {
  return transact(signal, previous => ({
    progress: recommendations.visit(previous, comboKey(words)), value: undefined,
  }), show)
}
