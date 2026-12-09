// Type snapshot from yw7148/devhub@a44bf690fe233cb0237646eb260580ac7d96e5fe (shared/api.ts).
export type TaskState = 'running' | 'completed' | 'failed' | 'interrupted'

type TaskId = number | bigint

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
}

export type TaskSubmission = { task: number | null; message: string }
export type AcceptedTask<Id extends TaskId = number> = { id: Id }
