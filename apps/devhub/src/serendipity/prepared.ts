import type { Idea } from './api'
import { comboKey, readSavedWord, type Trio } from './keywords'
import { archiveModel, validatePrepared } from './prepared-format.js'
import data from './prepared-ideas.json'
import { createRecommendationDeck, type RecommendationProgress } from './recommendation.js'

const historyKey = 'devhub.serendipity.prepared.v2'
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
const byKey = new Map(cards.map(card => [comboKey(card.words), card]))

export function preparedIdea(words: Trio) {
  return byKey.get(comboKey(words))?.idea
}

const recommendations = createRecommendationDeck(cards.map(({ words, idea }) => ({
  key: comboKey(words), words: words.map(word => word.label.toLowerCase()),
  categories: words.map(word => word.category), title: idea.title, description: idea.description,
})))
let memory: RecommendationProgress | undefined

function readHistory(storage: 'localStorage' | 'sessionStorage') {
  try { return recommendations.read(JSON.parse(window[storage].getItem(historyKey) ?? 'null')) }
  catch { return recommendations.read(null) }
}

export function drawPrepared(current?: Trio) {
  const candidates = [readHistory('localStorage'), readHistory('sessionStorage'), memory]
  const progress = candidates.reduce((latest, history) =>
    history && history.revision > (latest?.revision ?? 0) ? history : latest, undefined)
  let previous = progress
  if (!previous) {
    // Carry forward the short history saved by the previous release.
    try {
      const recent: unknown = JSON.parse(sessionStorage.getItem(legacyKey) ?? '[]')
      previous = recommendations.read({ seen: recent, recent })
    } catch { /* Storage can be disabled. */ }
  }
  const next = recommendations.draw(previous, current && comboKey(current))
  return { card: byKey.get(next.key)!, progress: next.progress }
}

export function rememberPrepared(progress: RecommendationProgress) {
  memory = progress
  const value = JSON.stringify(progress)
  try { localStorage.setItem(historyKey, value) }
  catch {
    try { sessionStorage.setItem(historyKey, value) }
    catch { /* Continue in memory when browser storage is disabled. */ }
  }
}
