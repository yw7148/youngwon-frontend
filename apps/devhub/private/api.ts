import type { WorkroomAccess } from '../src/workroom-session'
import { parse, stringify } from 'lossless-json'
import { apiOrigin } from '../src/public-api'
import { adminOperations } from './generated/admin-rest'
import type { AdminOperations, ColleagueRole, NoteSubmission, RecordId, TaskState, WorkshopSettingsInput } from './generated/admin-rest'
import type { PublicationInput, WorktableCategory } from '../src/api-contract'

export const labels = {
  running: '진행 중', completed: '완료', failed: '실패', interrupted: '중단',
} satisfies Record<TaskState, string>

export class ApiError extends Error {
  constructor(readonly status: number) {
    super('서버에 연결할 수 없습니다.')
  }
}

async function authorized<K extends keyof AdminOperations>(
  access: WorkroomAccess, operation: K, input: AdminOperations[K]['input'], signal?: AbortSignal,
): Promise<AdminOperations[K]['data']> {
  const token = access.getToken()
  if (!token) throw new ApiError(401)
  const { method, path } = adminOperations[operation]
  const { params, body }: { params?: Record<string, RecordId | string>; body?: object } = input
  const pathname = path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(String(params?.[name])))
  const response = await fetch(apiOrigin + pathname, {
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
  }) as AdminOperations[K]['data']
}

export function getTasks(access: WorkroomAccess, signal?: AbortSignal) {
  return authorized(access, 'listTasks', {}, signal)
}

export function sendTask(access: WorkroomAccess, task: RecordId | null, message: string) {
  return authorized(access, 'submitTask', { body: { task, message } })
}

export type Source = { kind: 'tasks' | 'notes'; id: RecordId }

export function getNotes(access: WorkroomAccess, signal?: AbortSignal) {
  return authorized(access, 'listNotes', {}, signal)
}

export function createNote(access: WorkroomAccess, submission: NoteSubmission) {
  return authorized(access, 'createNote', { body: submission })
}

export function saveNote(access: WorkroomAccess, id: RecordId, memo: string) {
  return authorized(access, 'updateNote', { params: { id }, body: { memo } })
}

export function saveCategory(access: WorkroomAccess, source: Source, category: WorktableCategory | null) {
  return authorized(access, source.kind === 'tasks' ? 'setTaskCategory' : 'setNoteCategory', {
    params: { id: source.id }, body: { category },
  })
}

export function deleteNote(access: WorkroomAccess, id: RecordId) {
  return authorized(access, 'deleteNote', { params: { id } })
}

export function publish(access: WorkroomAccess, source: Source, fields: PublicationInput) {
  return authorized(access, source.kind === 'tasks' ? 'publishTask' : 'publishNote', {
    params: { id: source.id }, body: fields,
  })
}

export function unpublish(access: WorkroomAccess, source: Source) {
  return authorized(access, source.kind === 'tasks' ? 'unpublishTask' : 'unpublishNote', { params: { id: source.id } })
}

export function getWorkshop(access: WorkroomAccess, signal: AbortSignal) {
  return authorized(access, 'getWorkshop', {}, signal)
}

export function getThread(access: WorkroomAccess, id: RecordId, signal: AbortSignal) {
  return authorized(access, 'getWorkshopThread', { params: { id } }, signal)
}

export function askColleagues(access: WorkroomAccess, id: RecordId, text: string, requestId: string, role?: ColleagueRole) {
  return authorized(access, 'postWorkshopMessage', { params: { id }, body: { text, requestId, role } })
}

export function markThreadRead(access: WorkroomAccess, id: RecordId, messageIds: string[]) {
  return authorized(access, 'markWorkshopRead', { params: { id }, body: { messageIds } })
}

export function saveWorkshopSettings(access: WorkroomAccess, settings: WorkshopSettingsInput) {
  return authorized(access, 'updateWorkshopSettings', { body: settings })
}

export function openScrum(access: WorkroomAccess, requestId: string) {
  return authorized(access, 'openWorkshopScrum', { body: { requestId } })
}

export function saveScrumDecision(
  access: WorkroomAccess, scrumId: string, id: RecordId, body: AdminOperations['saveWorkshopDecision']['input']['body'],
) {
  return authorized(access, 'saveWorkshopDecision', { params: { scrumId, id }, body })
}

export function retryWorkshopJob(access: WorkroomAccess, jobId: string, requestId: string) {
  return authorized(access, 'retryWorkshopJob', { params: { jobId }, body: { requestId } })
}
