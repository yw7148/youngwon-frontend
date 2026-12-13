import { InMemoryWebStorage, UserManager, WebStorageStateStore } from 'oidc-client-ts'

const authority = import.meta.env.VITE_DEVHUB_OIDC_ISSUER
export const oidc = authority ? new UserManager({
  authority,
  client_id: import.meta.env.VITE_DEVHUB_OIDC_CLIENT_ID || 'devhub-web',
  redirect_uri: window.location.origin + '/auth/callback',
  response_type: 'code',
  scope: 'openid',
  automaticSilentRenew: false,
  monitorSession: false,
  loadUserInfo: false,
  stateStore: new WebStorageStateStore({ store: window.sessionStorage }),
  userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
}) : null

let callback: ReturnType<UserManager['signinRedirectCallback']> | undefined

export function finishLogin(manager: UserManager) {
  if (window.location.pathname.replace(/\/$/, '') !== '/auth/callback') return manager.getUser()
  callback ??= manager.signinRedirectCallback().finally(() => {
    callback = undefined
    window.history.replaceState(null, '', '/admin')
  })
  return callback
}
