import { ErrorResponse, ErrorTimeout, InMemoryWebStorage, OidcClient, UserManager, WebStorageStateStore } from 'oidc-client-ts'
import type { User, UserManagerSettings } from 'oidc-client-ts'
import type { ScrumPosition } from './workroom-session'

export const renewWithinSeconds = 30
const callbackPath = '/auth/callback'
const callbackUri = window.location.origin + callbackPath
export const isAuthCallback = () => window.location.pathname.replace(/\/$/, '') === callbackPath

const authority = import.meta.env.VITE_DEVHUB_OIDC_ISSUER
const settings: UserManagerSettings | undefined = authority ? {
  authority,
  client_id: import.meta.env.VITE_DEVHUB_OIDC_CLIENT_ID || 'devhub-web',
  redirect_uri: callbackUri,
  silent_redirect_uri: callbackUri,
  response_type: 'code',
  scope: 'openid',
  automaticSilentRenew: false,
  accessTokenExpiringNotificationTimeInSeconds: renewWithinSeconds,
  includeIdTokenInSilentRenew: true,
  validateSubOnSilentRenew: true,
  silentRequestTimeoutInSeconds: 6,
  requestTimeoutInSeconds: 12,
  monitorSession: false,
  loadUserInfo: false,
  stateStore: new WebStorageStateStore({ store: window.sessionStorage }),
  userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
} : undefined

export const oidc = settings ? new UserManager(settings) : null
const resumeClient = oidc ? new OidcClient(oidc.settings, oidc.metadataService) : null

type ResumeState = { kind: 'workroom-resume'; subject?: string; position?: ScrumPosition }

export function resumeState(state: unknown): ResumeState | undefined {
  if (state && typeof state === 'object' && 'kind' in state && state.kind === 'workroom-resume') return state as ResumeState
}

export function needsLogin(error: unknown) {
  return error instanceof ErrorResponse && (
    ['login_required', 'interaction_required', 'consent_required', 'account_selection_required'].includes(error.error ?? '')
  )
}

export function deniedLogin(error: unknown) {
  return error instanceof ErrorResponse && error.error === 'access_denied'
}

export function canceledSwitch(error: unknown) {
  return error instanceof ErrorResponse && error.error === 'access_denied' && error.state === 'account-switch'
}

export function frameTimedOut(error: unknown) {
  // oidc-client-ts also uses ErrorTimeout for network fetches. Only a missed
  // iframe callback should cause a top-level retry.
  return error instanceof ErrorTimeout && error.message === 'IFrame timed out without a response'
}

export async function redirectToResume(resume: Omit<ResumeState, 'kind'>, idTokenHint: string | undefined, signal: AbortSignal) {
  if (!resumeClient) throw new Error('OIDC is unavailable')
  const state: ResumeState = { kind: 'workroom-resume', ...resume }
  const request = await resumeClient.createSigninRequest({
    prompt: 'none', nonce: crypto.randomUUID(), id_token_hint: idTokenHint, request_type: 'si:r', state,
  })
  if (signal.aborted || document.hidden) {
    await resumeClient.settings.stateStore.remove(request.state.id)
    return false
  }
  window.location.replace(request.url)
  return true
}

export function finishFramedLogin() {
  if (isAuthCallback()) void oidc?.signinSilentCallback()
}

let callback: ReturnType<UserManager['signinRedirectCallback']> | undefined

export function finishLogin(manager: UserManager) {
  if (!isAuthCallback()) return manager.getUser()
  callback ??= manager.signinRedirectCallback().finally(() => {
    callback = undefined
    window.history.replaceState(null, '', '/admin')
  })
  return callback
}
