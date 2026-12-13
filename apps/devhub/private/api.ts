import { parse, stringify } from 'lossless-json'
import { apiOrigin } from '../src/public-api'
import type { TaskId, AcceptedTask, Summary, Task, TaskState, TaskSubmission, PrivateNote, PublicNote, PublicationInput } from '../src/api-contract'
import type { ColleagueRole, Workshop, WorkshopDecision, WorkshopScrum, WorkshopSettings, WorkshopThread } from './workshop-contract'

export type { Summary, Task } from '../src/api-contract'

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

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(apiOrigin + path, { ...options, cache: 'no-store', redirect: 'error' })
  if (!response.ok) throw new ApiError(response.status)
  return parse(await response.text(), null, {
    parseNumber: value => {
      const number = Number(value)
      return /^-?\d+$/.test(value) && !Number.isSafeInteger(number) ? BigInt(value) : number
    },
  }) as T
}

export function getSummary(token: string, signal: AbortSignal) {
  return request<Summary<TaskId>>('/api/summary', { headers: { Authorization: 'Bearer ' + token }, signal })
}

export function getTasks(token: string, signal?: AbortSignal) {
  return request<Task<TaskId>[]>('/api/tasks', { headers: { Authorization: 'Bearer ' + token }, signal })
}

export function sendTask(token: string, task: TaskId | null, message: string) {
  return request<AcceptedTask<TaskId>>('/api/tasks', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: stringify({ task, message } satisfies TaskSubmission),
  })
}

export type Source = { kind: 'tasks' | 'notes'; id: TaskId }

export function authorized<T>(token: string, path: string, method = 'GET', body?: unknown, signal?: AbortSignal) {
  return request<T>(path, {
    method, signal,
    headers: { Authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: stringify(body) }),
  })
}

export function getNotes(token: string, signal?: AbortSignal) {
  return authorized<PrivateNote<TaskId>[]>(token, '/api/notes', 'GET', undefined, signal)
}

export function saveNote(token: string, id: TaskId | null, memo: string, colleagueRequestId?: string) {
  return authorized<PrivateNote<TaskId>>(token, id === null ? '/api/notes' : '/api/notes/' + id,
    id === null ? 'POST' : 'PUT', colleagueRequestId && id === null
      ? { memo, colleagues: true, requestId: colleagueRequestId }
      : { memo })
}

export function deleteNote(token: string, id: TaskId) {
  return authorized<object>(token, '/api/notes/' + id, 'DELETE')
}

export function publish(token: string, source: Source, fields: PublicationInput) {
  return authorized<PublicNote>(token, '/api/' + source.kind + '/' + source.id + '/publication', 'PUT', fields)
}

export function unpublish(token: string, source: Source) {
  return authorized<object>(token, '/api/' + source.kind + '/' + source.id + '/publication', 'DELETE')
}

const workshopPath = '/api/workshop'
const threadPath = (note: TaskId) => workshopPath + '/notes/' + note

export function getWorkshop(token: string, signal: AbortSignal) {
  return authorized<Workshop>(token, workshopPath, 'GET', undefined, signal)
}

export function getThread(token: string, note: TaskId, signal: AbortSignal) {
  return authorized<WorkshopThread>(token, threadPath(note), 'GET', undefined, signal)
}

export function askColleagues(token: string, note: TaskId, text: string, requestId: string, role?: ColleagueRole) {
  return authorized<WorkshopThread>(token, threadPath(note) + '/messages', 'POST', { text, requestId, role })
}

export function markThreadRead(token: string, note: TaskId, messageId: string) {
  return authorized<{ unread: number }>(token, threadPath(note) + '/read', 'PUT', { messageId })
}

export function saveWorkshopSettings(token: string, settings: Pick<WorkshopSettings, 'enabled' | 'time'>) {
  return authorized<WorkshopSettings>(token, workshopPath + '/settings', 'PUT', settings)
}

export function openScrum(token: string, requestId: string) {
  return authorized<WorkshopScrum | null>(token, workshopPath + '/scrums', 'POST', { requestId })
}

export function saveScrumDecision(token: string, scrum: string, note: TaskId, body: {
  action: WorkshopDecision['action']; text: string; requestId: string; task?: TaskId | null
}) {
  return authorized<WorkshopDecision>(token, workshopPath + '/scrums/' + scrum + '/items/' + note + '/decision', 'PUT', body)
}

export function retryWorkshopJob(token: string, job: string, requestId: string) {
  return authorized<{ jobId: string; status: 'queued' }>(token, workshopPath + '/jobs/' + job + '/retry', 'POST', { requestId })
}
