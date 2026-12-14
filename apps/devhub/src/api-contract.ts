import type { PublicationInput as RestPublicationInput, Task as RestTask } from '../private/generated/admin-rest'

export type { PublicNote } from './generated/public-rest'
export type { Category as WorktableCategory, PrivateNote, RecordId as TaskId } from '../private/generated/admin-rest'

// The publication form always provides a link value, including null for no link.
export type PublicationInput = Required<RestPublicationInput>
export type WorktableClassification = Partial<Pick<RestTask, 'category' | 'categorySource'>> & { title?: string | null }

// Optimistic worktable entries have no classification until polling updates them.
export type Task = Omit<RestTask, keyof WorktableClassification> & WorktableClassification
