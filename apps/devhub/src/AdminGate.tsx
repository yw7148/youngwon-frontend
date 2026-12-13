import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, RefObject } from 'react'
import type { User } from 'oidc-client-ts'
import { apiOrigin } from './public-api'
import { finishLogin, frameTimedOut, isAuthCallback, needsLogin, oidc, redirectToResume, renewWithinSeconds, restoreLogin, resumeState } from './oidc'
import { loginState, loginStateKey, readScrumSession, saveLoginState, saveScrumSession } from './workroom-session'
import type { ScrumPosition, WorkroomAccess, WorkroomContinuation } from './workroom-session'

type AdminModule = {
  mount: (element: HTMLElement, token: string, logout: () => void, continuation: WorkroomContinuation) =>
    (() => void) & { readPosition?: () => ScrumPosition | undefined }
}
type Session = { access: WorkroomAccess; module: AdminModule; position?: ScrumPosition }
type ActiveSession = { token: string; user?: User; controller: AbortController; renewing: boolean; rejected: boolean }

class AccessError extends Error {
  constructor(readonly status: number) {
    super('관리자 접근 확인 실패')
  }
}

async function authorize(token: string, signal: AbortSignal): Promise<AdminModule> {
  // The private module does not exist among the publicly served assets.
  const response = await fetch('/api/admin-ui', {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('javascript')) {
    throw new AccessError(response.status)
  }
  const code = await response.blob()
  signal.throwIfAborted()
  const url = URL.createObjectURL(code)
  try {
    const module = await import(/* @vite-ignore */ url) as AdminModule
    signal.throwIfAborted()
    if (typeof module.mount !== 'function') throw new Error('Invalid workroom module')
    return module
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function verifyRenewedAccess(token: string, signal: AbortSignal) {
  const response = await fetch(apiOrigin + '/api/tasks', {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  await response.body?.cancel()
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new AccessError(response.status)
  }
}

const messages = {
  loggedOut: 'DevHub에서 로그아웃했습니다.',
  expired: '로그인 세션이 만료됐습니다. 다시 로그인해 주세요.',
  reauthenticate: 'DevHub 세션을 이어갈 수 없습니다. 관리자 계정으로 다시 로그인해 주세요.',
  invalidSession: '로그인 세션을 확인할 수 없습니다. 다시 로그인해 주세요.',
  accessDenied: '이 Google 계정에는 관리자 권한이 없습니다.',
  workroomUnavailable: '관리자 권한 확인 또는 작업실 연결에 실패했습니다. 다시 로그인해 주세요.',
  loginFailed: '인증을 완료하지 못했습니다. Google 계정으로 다시 로그인해 주세요.',
  loginUnavailable: '로그인 서버에 연결할 수 없습니다.',
}
type GateStatus = keyof typeof messages

function accessStatus(error: unknown) {
  if (error instanceof AccessError) {
    if (error.status === 401) return 'invalidSession'
    if (error.status === 403) return 'accessDenied'
  }
  return 'workroomUnavailable'
}

function AdminMount({ session, logout, reading }: {
  session: Session; logout: () => void; reading: RefObject<(() => ScrumPosition | undefined) | null>
}) {
  const element = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    let mounted: ReturnType<AdminModule['mount']> | undefined
    // Mount a separate, protected React root after the shell's commit. This
    // also avoids mounting twice during StrictMode's development effect probe.
    queueMicrotask(() => {
      if (!cancelled && element.current) {
        mounted = session.module.mount(element.current, session.access.getToken() ?? '', logout, session)
        reading.current = mounted.readPosition ?? null
      }
    })
    return () => {
      cancelled = true
      reading.current = null
      mounted?.()
    }
  }, [session, logout, reading])
  return <div ref={element} />
}

export function AdminGate() {
  const [session, setSession] = useState<Session | null>(null)
  const [checking, setChecking] = useState(Boolean(oidc))
  const [status, setStatus] = useState<GateStatus | null>(null)
  const accessDenied = status === 'accessDenied'
  const pending = useRef<AbortController | null>(null)
  const active = useRef<ActiveSession | null>(null)
  const reading = useRef<(() => ScrumPosition | undefined) | null>(null)

  const endSession = useCallback((reason: GateStatus) => {
    pending.current?.abort()
    active.current?.controller.abort()
    active.current = null
    if (reason === 'accessDenied' || reason === 'loggedOut') saveScrumSession()
    setSession(null)
    setChecking(false)
    setStatus(reason)
    void oidc?.removeUser()
  }, [])
  const logout = useCallback(() => {
    if (oidc) saveLoginState('logged-out')
    endSession('loggedOut')
  }, [endSession])

  const rememberScrum = useCallback(() => {
    const subject = active.current?.user?.profile.sub
    if (!subject) return
    const position = reading.current?.()
    saveScrumSession(position ? { subject, position } : undefined)
  }, [])

  const renew = useCallback(async () => {
    const current = active.current
    if (!oidc || !current?.user || current.renewing || document.hidden) return
    current.renewing = true
    const { signal } = current.controller
    let redirecting = false
    try {
      let user: User | null
      try {
        user = await oidc.signinSilent()
      } catch (error) {
        if (signal.aborted) return
        if (!frameTimedOut(error)) throw error
        rememberScrum()
        redirecting = await redirectToResume({
          subject: current.user.profile.sub,
          position: reading.current?.(),
        }, current.user.id_token, signal)
        return
      }
      if (signal.aborted) {
        await oidc.removeUser()
        return
      }
      if (!user || user.expired || user.profile.sub !== current.user.profile.sub) {
        rememberScrum()
        endSession('reauthenticate')
        return
      }
      await verifyRenewedAccess(user.access_token, signal)
      if (signal.aborted) return
      current.user = user
      current.token = user.access_token
      current.rejected = false
    } catch (error) {
      if (!signal.aborted) {
        rememberScrum()
        endSession(error instanceof AccessError && error.status === 403 ? 'accessDenied' : 'reauthenticate')
      }
    } finally {
      if (!redirecting) current.renewing = false
    }
  }, [endSession, rememberScrum])

  const open = useCallback((module: AdminModule, token: string, user?: User, position?: ScrumPosition) => {
    const current: ActiveSession = { token, user, controller: new AbortController(), renewing: false, rejected: false }
    active.current = current
    const access: WorkroomAccess = {
      getToken() {
        if (active.current !== current) return
        if (current.rejected || current.user?.expired) {
          void renew()
          return
        }
        return current.token
      },
      rejected(token, status) {
        if (active.current !== current || current.token !== token) return
        if (status === 403) endSession('accessDenied')
        else if (current.user) {
          current.rejected = true
          void renew()
        } else endSession('invalidSession')
      },
    }
    setSession({ module, access, position })
  }, [endSession, renew])

  useEffect(() => {
    const pageHide = () => {
      // A history navigation must not restore a previous authenticated view.
      rememberScrum()
      document.getElementById('main')?.setAttribute('hidden', '')
      pending.current?.abort()
      active.current?.controller.abort()
      active.current = null
      setSession(null)
      void oidc?.removeUser()
    }
    const pageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    const checkOnResume = () => {
      const current = active.current
      const remaining = current?.user?.expires_in
      if (current?.rejected || (remaining !== undefined && remaining <= renewWithinSeconds)) void renew()
    }
    const visibility = () => {
      if (document.hidden) rememberScrum()
      else checkOnResume()
    }
    const changedLogin = (event: StorageEvent) => {
      if (event.key === loginStateKey && event.newValue === 'logged-out') endSession('loggedOut')
    }
    window.addEventListener('pagehide', pageHide)
    window.addEventListener('pageshow', pageShow)
    window.addEventListener('online', checkOnResume)
    window.addEventListener('storage', changedLogin)
    document.addEventListener('visibilitychange', visibility)
    const removeExpiring = oidc?.events.addAccessTokenExpiring(renew)
    const removeExpired = oidc?.events.addAccessTokenExpired(renew)
    const controller = new AbortController()
    pending.current = controller

    async function check() {
      let phase: 'login' | 'workroom' = 'login'
      try {
        if (!oidc) return
        const callback = isAuthCallback()
        const preference = loginState()
        const saved = readScrumSession()
        if (!callback && preference === 'logged-out') return
        let user: User | null
        try {
          user = callback ? await finishLogin(oidc) : await restoreLogin(oidc)
        } catch (error) {
          if (controller.signal.aborted) return
          if (!callback && frameTimedOut(error)) {
            if (await redirectToResume(saved ?? {}, undefined, controller.signal)) return
          } else if (!callback && needsLogin(error) && !preference && !saved) return
          throw error
        }
        if (controller.signal.aborted || !user) return
        if (user.expired) {
          setStatus('expired')
          await oidc.removeUser()
          return
        }
        const resume = resumeState(user.state)
        if ((!callback || resume) && loginState() === 'logged-out') {
          endSession('loggedOut')
          return
        }
        if (resume?.subject && resume.subject !== user.profile.sub) {
          setStatus('reauthenticate')
          await oidc.removeUser()
          return
        }
        const position = resume?.position ?? (saved?.subject === user.profile.sub ? saved.position : undefined)
        phase = 'workroom'
        const module = await authorize(user.access_token, controller.signal)
        if (!controller.signal.aborted) {
          if (user.expired) endSession('expired')
          else {
            saveLoginState('active')
            saveScrumSession()
            open(module, user.access_token, user, position)
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          await oidc?.removeUser()
          const nextStatus = phase === 'workroom' ? accessStatus(error) : needsLogin(error) ? 'reauthenticate' : 'loginFailed'
          if (nextStatus === 'accessDenied') saveScrumSession()
          setStatus(nextStatus)
        }
      } finally {
        if (!controller.signal.aborted) setChecking(false)
      }
    }
    void check()
    return () => {
      controller.abort()
      pending.current?.abort()
      active.current?.controller.abort()
      removeExpiring?.()
      removeExpired?.()
      window.removeEventListener('pagehide', pageHide)
      window.removeEventListener('pageshow', pageShow)
      window.removeEventListener('online', checkOnResume)
      window.removeEventListener('storage', changedLogin)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [endSession, open, rememberScrum, renew])

  async function signIn(switchAccount = false) {
    if (!oidc) return
    setChecking(true)
    try {
      if (switchAccount) {
        saveScrumSession()
        await oidc.removeUser()
      }
      await oidc.signinRedirect(switchAccount ? { prompt: 'select_account' } : undefined)
    } catch {
      setStatus('loginUnavailable')
      setChecking(false)
    }
  }

  async function localSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const key = String(new FormData(form).get('key') ?? '').trim()
    form.reset()
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setChecking(true)
    try {
      const module = await authorize(key, controller.signal)
      if (!controller.signal.aborted) open(module, key)
    } catch (error) {
      if (!controller.signal.aborted) setStatus(accessStatus(error))
    } finally {
      if (!controller.signal.aborted) setChecking(false)
    }
  }

  return (
    <main className="home admin-gate" id="main" tabIndex={-1}>
      {!session && <h1>관리자 공간</h1>}
      {session ? <AdminMount session={session} logout={logout} reading={reading} /> : (
        <section className="login-card">
          {!accessDenied && <p>관리자 인증이 필요한 공간입니다.</p>}
          <p role="status">{checking ? '인증 확인 중…' : status && messages[status]}</p>
          {oidc ? (
            <>
              {!accessDenied && <p>관리자 권한이 부여된 Google 계정으로 로그인해 주세요.</p>}
              <div className="login-actions">
                {!accessDenied && <button type="button" disabled={checking} onClick={() => void signIn()}>관리자 로그인</button>}
                <button type="button" className={accessDenied ? undefined : 'login-secondary'} disabled={checking} onClick={() => void signIn(true)}>다른 Google 계정으로 로그인</button>
                {accessDenied && <button type="button" className="login-secondary" disabled={checking} onClick={logout}>로그아웃</button>}
              </div>
            </>
          ) : import.meta.env.DEV ? (
            <form onSubmit={localSignIn}>
              <label>관리자 키 <input name="key" type="password" required /></label>
              <button disabled={checking}>로그인</button>
            </form>
          ) : <p>관리자 로그인 설정을 기다리고 있습니다.</p>}
          <a className="login-home" href="/">공개 작업실로 돌아가기</a>
          <details className="admin-install">
            <summary>iPhone 홈 화면에 추가</summary>
            <p>Safari에서 공유 메뉴를 열고 ‘홈 화면에 추가’를 탭하세요. ‘웹 앱으로 열기’가 표시되면 켠 상태로 추가하세요. 홈 화면에서 DevHub를 열어 로그인하면 작업대가 열립니다.</p>
          </details>
        </section>
      )}
    </main>
  )
}
