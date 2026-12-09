import type { AcceptedTask, Summary, Task, TaskState, TaskSubmission } from './api-contract'

export type { Summary, Task } from './api-contract'

export const labels = {
  running: '진행 중',
  completed: '완료',
  failed: '실패',
  interrupted: '중단',
} satisfies Record<TaskState, string>

const apiOrigin = import.meta.env.VITE_DEVHUB_API_ORIGIN ??
  (import.meta.env.PROD ? 'https://devhub-api.youngwon.me' : '')

export class ApiError extends Error {
  constructor(readonly status: number) {
    super('서버에 연결할 수 없습니다.')
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(apiOrigin + path, options)
  if (!response.ok) throw new ApiError(response.status)
  return response.json() as Promise<T>
}

export function getSummary(signal: AbortSignal) {
  return request<Summary>('/api/summary', { signal })
}

export function getTasks(token: string, signal?: AbortSignal) {
  return request<Task[]>('/api/tasks', { headers: { Authorization: 'Bearer ' + token }, signal })
}

export function sendTask(token: string, task: number | null, message: string) {
  return request<AcceptedTask>('/api/tasks', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ task, message } satisfies TaskSubmission),
  })
}
