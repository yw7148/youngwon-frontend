import groups from './words.json' with { type: 'json' }
import { safeFeedText, validKeyword } from './keyword-policy.js'

export const directTerms = [
  { label: '공기계', category: '컴퓨터와 기기', icon: 'star' },
  { label: '영상 편집', category: '영상과 사진', icon: 'star' },
  { label: '오픈월드', category: '게임과 놀이', icon: 'star' },
  { label: '실시간 반주', category: '소리와 음악', icon: 'star' },
]
export const publicWork = [
  { label: '사용자 약속', icon: 'book', title: '사용자에게 뭘 제공할까?', url: 'https://github.com/yw7148/youngwon-frontend/pull/36' },
  { label: 'PR 리뷰', icon: 'mail', title: '이 PR, 어디까지 볼까?', url: 'https://github.com/yw7148/pr-risk-lens/pull/1' },
]
const generalVocabulary = new Set(groups.flatMap(group => group.entries))
const vocabulary = new Set([
  ...generalVocabulary,
  ...directTerms.map(word => word.label),
])
export const archiveModel = 'gpt-6.2-sol (실행 시 표시명)'
export const preparationModel = 'Qwen3 4B'
export const preparedLibraryLimit = 384
const urlPatterns = {
  github: /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/,
  geeknews: /^https:\/\/news\.hada\.io\/topic\?id=\d{1,12}$/,
}

export function isTimestamp(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}

function publicText(value, maxLength) {
  return typeof value === 'string' && value.trim() === value && value.length <= maxLength
    && /[가-힣]/.test(value) && !/https?:|[\p{Cc}\p{Cf}<>]/u.test(value) && safeFeedText(value)
}

export function labelOf(word) {
  return typeof word === 'string' ? word : word.label
}

export function preparedKey(words) {
  return words.map(word => labelOf(word).toLowerCase()).sort().join('/')
}

export function validPreparedWord(word) {
  if (typeof word === 'string') return validKeyword(word) && vocabulary.has(word)
  if (!word || typeof word !== 'object' || Object.keys(word).length !== 5) return false
  const { feed, label, title, url, observedAt } = word
  return Object.hasOwn(urlPatterns, feed) && validKeyword(label)
    && typeof title === 'string' && title.trim() === title && title.length > 0 && title.length <= 180
    && safeFeedText(title) && typeof url === 'string' && safeFeedText(url) && urlPatterns[feed].test(url)
    && isTimestamp(observedAt)
}

export function validatePrepared(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > preparedLibraryLimit) throw Error('Invalid prepared library size')
  const keys = new Set()
  const titles = new Set()
  for (const [index, entry] of entries.entries()) {
    if (!entry || !Array.isArray(entry.words) || entry.words.length !== 3 || !entry.words.every(validPreparedWord)
      || new Set(entry.words.map(word => labelOf(word).toLowerCase())).size !== 3
      || !publicText(entry.title, 100) || !publicText(entry.description, 500)) {
      throw Error('Invalid prepared card #' + (index + 1))
    }
    if (entry.origin === 'archive') {
      if (Object.keys(entry).length !== 4 || entry.words.some(word => typeof word !== 'string')) {
        throw Error('Invalid archive card #' + (index + 1))
      }
    } else if (entry.origin === 'editorial') {
      if (Object.keys(entry).length !== 5 || (entry.batch !== 'a' && entry.batch !== 'b')
        || entry.words.some(word => !generalVocabulary.has(word))) {
        throw Error('Invalid editorial card #' + (index + 1))
      }
    } else if (entry.origin !== 'local' || Object.keys(entry).length !== (entry.edited === true ? 7 : 6)
      || entry.model !== preparationModel || !isTimestamp(entry.generatedAt)
      || entry.words.some(word => typeof word !== 'string' && word.observedAt > entry.generatedAt)) {
      throw Error('Invalid generated card #' + (index + 1))
    }
    const key = preparedKey(entry.words)
    if (keys.has(key) || titles.has(entry.title)) throw Error('Duplicate prepared card #' + (index + 1))
    keys.add(key)
    titles.add(entry.title)
  }
  return entries
}
