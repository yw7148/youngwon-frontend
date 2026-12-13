import type { TaskId } from '../src/api-contract'

// Administrator-only contract from yw7148/devhub, shared/api.ts.
export type ColleagueRole = 'secretary' | 'inventor' | 'critic'
export type WorkshopStatus = 'queued' | 'running' | 'ready' | 'failed'
export type WorkshopSettings = { enabled: boolean; time: string; timezone: 'Asia/Seoul' }
export type WorkshopMessage = { id: string; author: ColleagueRole | 'owner'; text: string; createdAt: string }
export type NoteMode = 'record' | 'discuss' | 'develop'
export type NoteSubmission = { memo: string; mode: NoteMode; requestId: string; roles?: ColleagueRole[]; classify?: boolean }
export type WorkshopUnreadSummary = {
  unread: number
  unreadAuthors: ColleagueRole[]
  firstUnreadMessageId: string | null
}
export type WorkshopUnread = WorkshopUnreadSummary & { unreadMessageIds: string[] }
export type WorkshopInboxItem = {
  noteId: TaskId
  status: WorkshopStatus
  jobId: string
  message?: WorkshopMessage
} & WorkshopUnreadSummary
export type WorkshopThread = {
  noteId: TaskId
  status: WorkshopStatus | 'idle'
  jobId: string | null
  messages: WorkshopMessage[]
} & WorkshopUnread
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
