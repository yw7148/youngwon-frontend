import type { TaskId } from '../src/api-contract'
import { authorized } from './api'

// Contract coordinated with the DevHub backend owner. Keep interview data
// inside the authenticated workroom bundle.
export const interviewFieldKeys = ['audience', 'situation', 'pain', 'desiredChange', 'successCriteria'] as const
export type InterviewField = typeof interviewFieldKeys[number]
export type InterviewEdits = Partial<Record<InterviewField, string>>

type Evidence = { kind: 'note' | 'answer' | 'manual'; text: string }
export type DraftField = { value: string; source: 'owner' | 'inference'; evidence: Evidence[]; locked: boolean }
export type InterviewTurn = { question: string; answer: string }
export type Interview = {
  id: string
  status: 'queued' | 'running' | 'ready' | 'failed'
  state: 'draft' | 'confirmed'
  revision: number
  question: string | null
  fields: Record<InterviewField, DraftField | null>
  turns: InterviewTurn[]
}

const interviewPath = (noteId: TaskId) => '/api/interviews/notes/' + noteId
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

function isEvidence(value: unknown): value is Evidence {
  return isRecord(value) && (value.kind === 'note' || value.kind === 'answer' || value.kind === 'manual') &&
    typeof value.text === 'string'
}

function isDraftField(value: unknown): value is DraftField {
  return isRecord(value) && typeof value.value === 'string' && (value.source === 'owner' || value.source === 'inference') &&
    typeof value.locked === 'boolean' && Array.isArray(value.evidence) && value.evidence.every(isEvidence)
}

function isTurn(value: unknown): value is InterviewTurn {
  return isRecord(value) && typeof value.question === 'string' && typeof value.answer === 'string'
}

function isInterview(value: unknown): value is Interview {
  if (!isRecord(value)) return false
  const fields = value.fields
  return typeof value.id === 'string' && Boolean(value.id) &&
    (value.status === 'queued' || value.status === 'running' || value.status === 'ready' || value.status === 'failed') &&
    (value.state === 'draft' || value.state === 'confirmed') &&
    typeof value.revision === 'number' && Number.isSafeInteger(value.revision) && value.revision >= 0 &&
    (value.question === null || typeof value.question === 'string') &&
    isRecord(fields) && interviewFieldKeys.every(key => fields[key] === null || isDraftField(fields[key])) &&
    Array.isArray(value.turns) && value.turns.every(isTurn)
}

async function interviewRequest(token: string, noteId: TaskId, signal: AbortSignal, method = 'GET', suffix = '', body?: unknown) {
  const data = await authorized<unknown>(token, interviewPath(noteId) + suffix, method, body, signal)
  if (!isRecord(data) || data.noteId !== noteId || (data.interview !== null && !isInterview(data.interview))) {
    throw new Error('Invalid note interview response')
  }
  return data.interview
}

export function getNoteInterview(token: string, noteId: TaskId, signal: AbortSignal) {
  return interviewRequest(token, noteId, signal)
}

export type InterviewAction =
  | { type: 'start' }
  | { type: 'answer'; answer: string }
  | { type: 'edit'; fields: InterviewEdits }
  | { type: 'confirm' | 'reopen' }
  | { type: 'retry' }

export type InterviewMutation = { action: InterviewAction; requestId: string; interview?: Pick<Interview, 'id' | 'revision'> }

export async function changeNoteInterview(token: string, noteId: TaskId, mutation: InterviewMutation, signal: AbortSignal) {
  const { action, requestId, interview } = mutation
  if (action.type === 'start') {
    const started = await interviewRequest(token, noteId, signal, 'POST', '', { requestId })
    if (!started) throw new Error('Missing started interview')
    return started
  }
  if (!interview) throw new Error('Missing interview reference')
  const path = '/' + encodeURIComponent(interview.id)
  const current = { revision: interview.revision, requestId }
  let result: Interview | null
  switch (action.type) {
    case 'answer':
      result = await interviewRequest(token, noteId, signal, 'POST', path + '/answers', { ...current, answer: action.answer })
      break
    case 'edit':
      result = await interviewRequest(token, noteId, signal, 'PUT', path + '/draft', { ...current, fields: action.fields })
      break
    case 'retry':
      result = await interviewRequest(token, noteId, signal, 'POST', path + '/retry', current)
      break
    default:
      result = await interviewRequest(token, noteId, signal, 'PUT', path + '/state', { ...current, action: action.type })
  }
  if (!result || result.id !== interview.id) throw new Error('Mismatched interview response')
  return result
}
