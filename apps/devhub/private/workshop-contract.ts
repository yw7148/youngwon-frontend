import type { TaskId } from '../src/api-contract'

// Administrator-only contract from yw7148/devhub, shared/api.ts.
export type ColleagueRole = 'secretary' | 'inventor' | 'critic'
export type WorkshopStatus = 'queued' | 'running' | 'ready' | 'failed'
export type WorkshopSettings = { enabled: boolean; time: string; timezone: 'Asia/Seoul' }
export type WorkshopMessage = { id: string; author: ColleagueRole | 'owner'; text: string; createdAt: string }
export type WorkshopInboxItem = {
  noteId: TaskId
  unread: number
  status: WorkshopStatus
  jobId: string
  message?: WorkshopMessage
}
export type WorkshopThread = {
  noteId: TaskId
  unread: number
  status: WorkshopStatus | 'idle'
  jobId: string | null
  messages: WorkshopMessage[]
}
export type WorkshopDecision = {
  action: 'decide' | 'defer' | 'start'
  text: string
  taskId: TaskId | null
  createdAt: string
}
export type WorkshopScrum = {
  id: string
  date: string
  createdAt: string
  status: WorkshopStatus
  jobId: string
  items: { noteId: TaskId; messages: WorkshopMessage[]; decision: WorkshopDecision | null }[]
}
export type Workshop = {
  available: boolean
  settings: WorkshopSettings
  inbox: WorkshopInboxItem[]
  scrums: WorkshopScrum[]
  activity: Partial<Record<ColleagueRole, { queued: number; running: number }>>
}
