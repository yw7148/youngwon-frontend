import type { FeedId, Trio } from './keywords'

type SourceWord = { feed: FeedId; label: string; title: string; url: string; observedAt: string }
type PreparedWord = string | SourceWord
type Card = { words: Trio<PreparedWord>; title: string; description: string }
export type EditorialBatch = 'a' | 'b'
type Entry = (Card & { origin: 'archive' })
  | (Card & { origin: 'editorial'; batch: EditorialBatch })
  | (Card & { origin: 'local'; model: string; generatedAt: string; edited?: true })

export const directTerms: Array<{ label: string; category: string; icon: string }>
export const publicWork: Array<{ label: string; icon: string; title: string; url: string }>
export const archiveModel: string
export const preparationModel: string
export const preparedLibraryLimit: number
export function isTimestamp(value: unknown): value is string
export function labelOf(word: PreparedWord): string
export function preparedKey(words: Trio<PreparedWord>): string
export function validPreparedWord(word: unknown): word is PreparedWord
export function validatePrepared(entries: unknown): Entry[]
