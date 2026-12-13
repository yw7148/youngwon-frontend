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

export type WorkroomContinuation = { access: WorkroomAccess; position?: ScrumPosition }
