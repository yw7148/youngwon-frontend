import type { NoteSubmission } from './generated/admin-rest'

export type {
  ColleagueRole, NoteSubmission, Workshop, WorkshopDecision, WorkshopInboxItem, WorkshopMessage,
  WorkshopReadState as WorkshopUnread, WorkshopScrum, WorkshopSettings, WorkshopStatus, WorkshopThread,
} from './generated/admin-rest'

export type NoteMode = NoteSubmission['mode']
