import type { Idea } from './api'
import { comboKey, readSavedWord, type Trio } from './keywords'
import { archiveModel, validatePrepared } from './prepared-format.js'
import data from './prepared-ideas.json'

const recentKey = 'devhub.serendipity.prepared.v1'
const cards = validatePrepared(data).map(entry => {
  const words = entry.words.map(word => typeof word === 'string'
    ? readSavedWord({ label: word, kind: 'general' })
    : readSavedWord({ label: word.label, kind: 'trend', source: word }))
  if (words.some(word => !word)) throw Error('Invalid prepared keyword')
  const trio = words as Trio
  const sources = trio.filter(word => word.source)
  const idea: Idea = entry.origin === 'archive'
    ? { title: entry.title, description: entry.description, model: archiveModel, origin: 'archive' }
    : { title: entry.title, description: entry.description, model: entry.model, origin: 'local', generatedAt: entry.generatedAt, edited: entry.edited, sources }
  return { words: trio, idea }
})
const byKey = new Map(cards.map(card => [comboKey(card.words), card]))

export function preparedIdea(words: Trio) {
  return byKey.get(comboKey(words))?.idea
}

export function readRecentCards(): string[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(recentKey) ?? '[]')
    return Array.isArray(value) ? value.filter(key => typeof key === 'string' && byKey.has(key)).slice(-11) : []
  } catch { return [] }
}

export function rememberCards(recent: string[]) {
  try { sessionStorage.setItem(recentKey, JSON.stringify(recent)) } catch { /* In-memory history is still available. */ }
}

export function drawPrepared(recent: string[], current?: Trio) {
  const currentKey = current && comboKey(current)
  const options = cards.filter(card => comboKey(card.words) !== currentKey)
  const available = options.length ? options : cards
  const recentSet = new Set(recent)
  const unseen = available.filter(card => !recentSet.has(comboKey(card.words)))
  if (!unseen.length) {
    const oldest = recent.find(key => key !== currentKey && byKey.has(key))
    return oldest ? byKey.get(oldest)! : available[Math.floor(Math.random() * available.length)]
  }
  const recentWords = new Set(recent.slice(-3).flatMap(key => byKey.get(key)?.words.map(word => word.label.toLowerCase()) ?? []))
  const countOverlap = (card: typeof cards[number]) => card.words.filter(word => recentWords.has(word.label.toLowerCase())).length
  const smallest = Math.min(...unseen.map(countOverlap))
  const pool = unseen.filter(card => countOverlap(card) === smallest)
  return pool[Math.floor(Math.random() * pool.length)]
}
