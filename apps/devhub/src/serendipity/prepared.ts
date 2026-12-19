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
let memory: RecommendationProgress | undefined

function readHistory(storage: 'localStorage' | 'sessionStorage', key: string) {
  try {
    const value: unknown = JSON.parse(window[storage].getItem(key) ?? 'null')
    if (value && typeof value === 'object' && 'seen' in value && Array.isArray(value.seen)) {
      return recommendations.read(value)
    }
  } catch { /* Storage may be unavailable or contain stale data. */ }
}

function earlierHistory() {
  const previous = readHistory('localStorage', previousKey) ?? readHistory('sessionStorage', previousKey)
  if (previous) return previous
  try {
    const recent: unknown = JSON.parse(sessionStorage.getItem(legacyKey) ?? '[]')
    return recommendations.read({ seen: recent, recent })
  } catch { return recommendations.read(null) }
}

function tabHistory(shared?: RecommendationProgress) {
  const candidates = [shared, memory, readHistory('sessionStorage', historyKey)]
  return candidates.reduce((latest, value) =>
    value && value.revision > (latest?.revision ?? -1) ? value : latest, undefined) ?? earlierHistory()
}

type RecommendationChange<T> = { progress: RecommendationProgress; value: T }

async function transact<T>(
  signal: AbortSignal,
  change: (history: RecommendationProgress) => RecommendationChange<T>,
  show: (value: T) => void,
) {
  function apply(shared: boolean) {
    if (signal.aborted) return
    if (shared) {
      const storedHistory = readHistory('localStorage', historyKey)
      const previous = storedHistory ?? tabHistory()
      const next = change(previous)
      let stored = false
      try {
        localStorage.setItem(historyKey, JSON.stringify(next.progress))
        stored = true
      } catch { /* Fall back to a per-tab history. */ }
      if (stored) {
        // The caller commits the rendered card synchronously in this lock.
        try { show(next.value) }
        catch (error) {
          try {
            if (storedHistory) localStorage.setItem(historyKey, JSON.stringify(storedHistory))
            else localStorage.removeItem(historyKey)
          } catch { /* Storage permissions may have changed. */ }
          throw error
        }
        return
      }
      showInTab(change(tabHistory(previous)))
    } else {
      const previous = memory ?? readHistory('sessionStorage', historyKey)
        ?? readHistory('localStorage', historyKey) ?? earlierHistory()
      showInTab(change(previous))
    }
  }

  function showInTab(next: RecommendationChange<T>) {
    show(next.value)
    memory = next.progress
    try { sessionStorage.setItem(historyKey, JSON.stringify(next.progress)) }
    catch { /* Continue in memory if storage is disabled. */ }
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
  return transact(signal, previous => {
    const next = recommendations.draw(previous, current && comboKey(current))
    return { progress: next.progress, value: byKey.get(next.key)! }
  }, show)
}

export function showVisitedPrepared(words: Trio, signal: AbortSignal, show: () => void) {
  return transact(signal, previous => ({
    progress: recommendations.visit(previous, comboKey(words)), value: undefined,
  }), show)
}
