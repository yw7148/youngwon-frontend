export type WorkroomAccess = {
  getToken: () => string | undefined
  rejected: (token: string, status: 401 | 403) => void
}

export type ScrumPosition = {
  scrumId: string
  scrollTop: number
  agendaId?: string
  agendaOffset?: number
}

export type WorkroomContinuation = { access: WorkroomAccess; position?: ScrumPosition; switchAccount?: () => void }

export type ReadingSession = { subject: string; position: ScrumPosition }

export const loginStateKey = 'devhub.login-state'
const readingKey = 'devhub.scrum-position'

export function loginState() {
  try {
    return localStorage.getItem(loginStateKey)
  } catch {
    return null
  }
}

export function saveLoginState(value: 'active' | 'logout-unconfirmed' | 'signed-out') {
  try {
    localStorage.setItem(loginStateKey, value)
  } catch { /* Memory-only logout still works if storage is disabled. */ }
}

export function readScrumSession(): ReadingSession | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(readingKey) ?? 'null') as ReadingSession | null
    if (typeof saved?.subject === 'string' && typeof saved.position?.scrumId === 'string' &&
        Number.isFinite(saved.position.scrollTop)) return saved
  } catch { /* Invalid or unavailable storage has no position to restore. */ }
}

export function saveScrumSession(value?: ReadingSession) {
  try {
    if (value) sessionStorage.setItem(readingKey, JSON.stringify(value))
    else sessionStorage.removeItem(readingKey)
  } catch { /* The current workroom remains usable without a saved position. */ }
}
