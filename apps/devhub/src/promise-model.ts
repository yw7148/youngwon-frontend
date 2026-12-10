// Public, browser-side contract for the isolated product conversation.
export const promiseTitle = '사용자에게 뭘 제공할까?'
export const promisePath = '/user-promise'
export const fields = [
  ['audience', '대상 사용자', '누구에게?'],
  ['context', '상황과 불편', '언제, 무엇이 어려운가?'],
  ['change', '사용자가 얻는 변화', '무엇이 달라지는가?'],
  ['criterion', '검증 기준', '어떤 관찰로 확인할까?'],
] as const

export type FieldKey = typeof fields[number][0]
export type Draft = Record<FieldKey, { value: string; evidence: string[]; assumption: string }>
export type Edits = Partial<Record<FieldKey, string>>
export type Turn = { answer: string; question: string }
export type Result = { question: string; draft: Draft; remaining: string[] }
export type Confirmed = { id: string; created: string; idea: string; values: Record<FieldKey, string> }

const prefix = 'devhub:user-promise:v1:'
export function loadConfirmed(): Confirmed[] {
  const records: Confirmed[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(prefix)) continue
    try {
      const item: Confirmed = JSON.parse(localStorage.getItem(key) ?? '')
      if (item.id === key.slice(prefix.length) && typeof item.idea === 'string' &&
          typeof item.created === 'string' && Number.isFinite(Date.parse(item.created)) &&
          fields.every(([field]) => typeof item.values?.[field] === 'string')) records.push(item)
    } catch { /* Ignore malformed records, never overwrite them. */ }
  }
  return records.sort((a, b) => b.created.localeCompare(a.created))
}
export function saveConfirmed(idea: string, values: Confirmed['values']): Confirmed {
  const record: Confirmed = { id: crypto.randomUUID(), created: new Date().toISOString(), idea, values }
  // Each confirmation is a new immutable record, not a shared array rewrite.
  localStorage.setItem(prefix + record.id, JSON.stringify(record))
  return record
}

export async function askModel(turns: Turn[], edits: Edits): Promise<Result> {
  let response: Response
  try {
    response = await fetch('/api/user-promise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turns, edits }),
      cache: 'no-store',
      signal: AbortSignal.timeout(50_000),
    })
  } catch {
    throw new Error('AI 연결에 실패했습니다. 입력을 유지했으니 다시 시도해 주세요.')
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    if (data?.error === 'preview_price') throw new Error('프리뷰 모델의 무료 요금 또는 지원 상태를 확인하지 못했습니다. 요청을 중지했습니다.')
    if (data?.error === 'gateway_verification') throw new Error('AI Gateway 계정 확인이 필요합니다. 입력을 유지했습니다.')
    if (data?.error === 'gateway_payment') throw new Error('AI Gateway 크레딧 또는 예산 제한으로 요청할 수 없습니다. 입력을 유지했습니다.')
    if (data?.error === 'gateway_access') throw new Error('AI Gateway 프로젝트 또는 모델 접근 권한을 확인해 주세요. 입력을 유지했습니다.')
    if (response.status === 503) throw new Error('AI 모델 연결이 아직 설정되지 않았습니다. 설정 완료 후 다시 시도해 주세요.')
    if (response.status === 429) throw new Error('AI 요청이 잠시 제한되었습니다. 잠시 후 다시 시도해 주세요.')
    throw new Error('AI 응답을 받지 못했습니다. 입력을 유지했으니 다시 시도해 주세요.')
  }
  let result: Result
  try {
    result = await response.json()
    if (typeof result.question !== 'string' || !result.question.trim() ||
        !Array.isArray(result.remaining) || !result.remaining.every(item => typeof item === 'string') ||
        !fields.every(([key]) => typeof result.draft[key].value === 'string' &&
          typeof result.draft[key].assumption === 'string' &&
          Array.isArray(result.draft[key].evidence) && result.draft[key].evidence.every(item => typeof item === 'string'))) {
      throw new Error('Invalid response')
    }
  } catch {
    throw new Error('AI 응답 형식을 확인하지 못했습니다. 다시 시도해 주세요.')
  }
  return result
}
