import type { WorkroomAccess } from '../src/workroom-session'
import { parse, stringify } from 'lossless-json'
import { apiOrigin } from '../src/public-api'
import type { TaskId, AcceptedTask, Task, TaskState, TaskSubmission, PrivateNote, PublicNote, PublicationInput, WorktableCategory } from '../src/api-contract'
import type { ColleagueRole, NoteSubmission, Workshop, WorkshopDecision, WorkshopScrum, WorkshopSettings, WorkshopThread, WorkshopUnread } from './workshop-contract'

export const labels = {
  running: '진행 중',
  completed: '완료',
  failed: '실패',
  interrupted: '중단',
} satisfies Record<TaskState, string>

export class ApiError extends Error {
  constructor(readonly status: number) {
    super('서버에 연결할 수 없습니다.')
  }
}

async function authorized<T>(access: WorkroomAccess, path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = access.getToken()
  if (!token) throw new ApiError(401)
  const response = await fetch(apiOrigin + path, {
    method, signal, cache: 'no-store', redirect: 'error',
    headers: { Authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: stringify(body) }),
  })
  if (!response.ok) {
    if (!signal?.aborted && (response.status === 401 || response.status === 403)) access.rejected(token, response.status)
    throw new ApiError(response.status)
  }
  return parse(await response.text(), null, {
    parseNumber: value => {
      const number = Number(value)
      return /^-?\d+$/.test(value) && !Number.isSafeInteger(number) ? BigInt(value) : number
    },
  }) as T
}

export function getTasks(access: WorkroomAccess, signal?: AbortSignal) {
  return authorized<Task<TaskId>[]>(access, '/api/tasks', 'GET', undefined, signal)
}

export function sendTask(access: WorkroomAccess, task: TaskId | null, message: string) {
  return authorized<AcceptedTask<TaskId>>(access, '/api/tasks', 'POST', { task, message } satisfies TaskSubmission)
}

export type Source = { kind: 'tasks' | 'notes'; id: TaskId }

export function getNotes(access: WorkroomAccess, signal?: AbortSignal) {
  return authorized<PrivateNote<TaskId>[]>(access, '/api/notes', 'GET', undefined, signal)
}

export function createNote(access: WorkroomAccess, submission: NoteSubmission) {
  return authorized<PrivateNote<TaskId>>(access, '/api/notes', 'POST', submission)
}

export function saveNote(access: WorkroomAccess, id: TaskId, memo: string) {
  return authorized<PrivateNote<TaskId>>(access, '/api/notes/' + id, 'PUT', { memo })
}

export function saveCategory(access: WorkroomAccess, source: Source, category: WorktableCategory | null) {
  return authorized<{ category: WorktableCategory | null; categorySource: 'manual' }>(
    access, '/api/' + source.kind + '/' + source.id + '/category', 'PUT', { category },
  )
}

export function deleteNote(access: WorkroomAccess, id: TaskId) {
  return authorized<object>(access, '/api/notes/' + id, 'DELETE')
}

export function publish(access: WorkroomAccess, source: Source, fields: PublicationInput) {
  return authorized<PublicNote>(access, '/api/' + source.kind + '/' + source.id + '/publication', 'PUT', fields)
}

export function unpublish(access: WorkroomAccess, source: Source) {
  return authorized<object>(access, '/api/' + source.kind + '/' + source.id + '/publication', 'DELETE')
}

const workshopPath = '/api/workshop'
const threadPath = (note: TaskId) => workshopPath + '/notes/' + note

export function getWorkshop(access: WorkroomAccess, signal: AbortSignal) {
  return authorized<Workshop>(access, workshopPath, 'GET', undefined, signal)
}

export function getThread(access: WorkroomAccess, note: TaskId, signal: AbortSignal) {
  return authorized<WorkshopThread>(access, threadPath(note), 'GET', undefined, signal)
}

export function askColleagues(access: WorkroomAccess, note: TaskId, text: string, requestId: string, role?: ColleagueRole) {
  return authorized<WorkshopThread>(access, threadPath(note) + '/messages', 'POST', { text, requestId, role })
}

export function markThreadRead(access: WorkroomAccess, note: TaskId, messageIds: string[]) {
  return authorized<WorkshopUnread>(access, threadPath(note) + '/read', 'PUT', { messageIds })
}

export function saveWorkshopSettings(access: WorkroomAccess, settings: Pick<WorkshopSettings, 'enabled' | 'time'>) {
  return authorized<WorkshopSettings>(access, workshopPath + '/settings', 'PUT', settings)
}

export function openScrum(access: WorkroomAccess, requestId: string) {
  return authorized<WorkshopScrum | null>(access, workshopPath + '/scrums', 'POST', { requestId })
}

export function saveScrumDecision(access: WorkroomAccess, scrum: string, note: TaskId, body: {
  action: WorkshopDecision['action']; text: string; requestId: string; task?: TaskId | null
}) {
  return authorized<WorkshopDecision>(access, workshopPath + '/scrums/' + scrum + '/items/' + note + '/decision', 'PUT', body)
}

export function retryWorkshopJob(access: WorkroomAccess, job: string, requestId: string) {
  return authorized<{ jobId: string; status: 'queued' }>(access, workshopPath + '/jobs/' + job + '/retry', 'POST', { requestId })
}
