// Type snapshot from yw7148/devhub@24042f39e77eae4f787a20adc34519426ae993ba (shared/api.ts).
export type TaskState = 'running' | 'completed' | 'failed' | 'interrupted'

export type TaskId = number | bigint

export type TaskMessage<Id extends TaskId = number> = {
  task: Id
  role: 'user' | 'assistant' | 'system'
  content: string
}

export type RecentTask<Id extends TaskId = number> = { id: Id; state: TaskState }

export type Summary<Id extends TaskId = number> = {
  counts: Record<TaskState, number>
  recent: RecentTask<Id>[]
}

export type Task<Id extends TaskId = number> = RecentTask<Id> & {
  created: string | null
  messages?: TaskMessage<Id>[]
  publication?: PublicNote
} & WorktableClassification

export type TaskSubmission = { task: TaskId | null; message: string }
export type AcceptedTask<Id extends TaskId = number> = { id: Id }

// Worktable contract coordinated with the DevHub backend owner.
export type PublicationInput = { title: string; memo: string; link: string | null }
export type PublicNote = PublicationInput & { id: string; publishedAt: string }
export type WorktableCategory = 'development' | 'design' | 'research' | 'operations' | 'planning' | 'other'
export type WorktableClassification = {
  title?: string | null
  category?: WorktableCategory | null
  categorySource?: 'ai' | 'manual' | null
}
export type PrivateNote<Id extends TaskId = number> = {
  id: Id
  memo: string
  createdAt: string
  updatedAt: string
  publication?: PublicNote
} & WorktableClassification
