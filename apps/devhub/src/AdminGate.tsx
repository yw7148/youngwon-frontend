import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { finishLogin, oidc } from './oidc'

type AdminModule = {
  mount: (element: HTMLElement, token: string, logout: () => void) => () => void
}
type Session = { token: string; module: AdminModule }

class AccessError extends Error {
  constructor(readonly status: number) {
    super('관리자 접근 확인 실패')
  }
}

async function authorize(token: string, signal: AbortSignal): Promise<Session> {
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
    return { token, module }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function errorMessage(error: unknown) {
  if (error instanceof AccessError) {
    if (error.status === 401) return '로그인 세션을 확인할 수 없습니다. 다시 로그인해 주세요.'
    if (error.status === 403) return '관리자 권한이 없는 계정입니다. 관리자 계정으로 로그인해 주세요.'
  }
  return '관리자 권한 확인 또는 작업실 연결에 실패했습니다. 다시 로그인해 주세요.'
}

function AdminMount({ session, logout }: { session: Session; logout: () => void }) {
  const element = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    let unmount: (() => void) | undefined
    // Mount a separate, protected React root after the shell's commit. This
    // also avoids mounting twice during StrictMode's development effect probe.
    queueMicrotask(() => {
      if (!cancelled && element.current) {
        unmount = session.module.mount(element.current, session.token, logout)
      }
    })
    return () => {
      cancelled = true
      unmount?.()
    }
  }, [session, logout])
  return <div ref={element} />
}

export function AdminGate() {
  const [session, setSession] = useState<Session | null>(null)
  const [checking, setChecking] = useState(Boolean(oidc))
  const [status, setStatus] = useState('')
  const pending = useRef<AbortController | null>(null)

  const logout = useCallback(() => {
    pending.current?.abort()
    setSession(null)
    setChecking(false)
    setStatus('세션이 종료되었습니다. 다시 로그인해 주세요.')
    void oidc?.removeUser()
  }, [])

  useEffect(() => {
    const pageHide = () => {
      // A history navigation must not restore a previous authenticated view.
      document.getElementById('main')?.setAttribute('hidden', '')
      logout()
    }
    const pageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pagehide', pageHide)
    window.addEventListener('pageshow', pageShow)
    const removeExpired = oidc?.events.addAccessTokenExpired(logout)
    const controller = new AbortController()
    pending.current = controller

    async function check() {
      let phase: 'login' | 'workroom' = 'login'
      try {
        if (!oidc) return
        const user = await finishLogin(oidc)
        if (controller.signal.aborted || !user) return
        if (user.expired) {
          setStatus('로그인 세션이 만료됐습니다. 다시 로그인해 주세요.')
          await oidc.removeUser()
          return
        }
        phase = 'workroom'
        const next = await authorize(user.access_token, controller.signal)
        if (!controller.signal.aborted) setSession(next)
      } catch (error) {
        if (!controller.signal.aborted) {
          await oidc?.removeUser()
          setStatus(phase === 'login' ? '인증을 완료하지 못했습니다. Google 계정으로 다시 로그인해 주세요.' : errorMessage(error))
        }
      } finally {
        if (!controller.signal.aborted) setChecking(false)
      }
    }
    void check()
    return () => {
      controller.abort()
      pending.current?.abort()
      removeExpired?.()
      window.removeEventListener('pagehide', pageHide)
      window.removeEventListener('pageshow', pageShow)
    }
  }, [logout])

  async function signIn() {
    if (!oidc) return
    setChecking(true)
    try {
      await oidc.signinRedirect()
    } catch {
      setStatus('로그인 서버에 연결할 수 없습니다.')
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
      const next = await authorize(key, controller.signal)
      if (!controller.signal.aborted) setSession(next)
    } catch (error) {
      if (!controller.signal.aborted) setStatus(errorMessage(error))
    } finally {
      if (!controller.signal.aborted) setChecking(false)
    }
  }

  return (
    <main className="home admin-gate" id="main" tabIndex={-1}>
      {!session && <h1>관리자 공간</h1>}
      {session ? <AdminMount session={session} logout={logout} /> : (
        <section className="login-card">
          <p>관리자 인증이 필요한 공간입니다.</p>
          {oidc ? (
            <>
              <p>관리자 권한이 부여된 Google 계정으로 로그인해 주세요.</p>
              <button type="button" disabled={checking} onClick={() => void signIn()}>관리자 로그인</button>
            </>
          ) : import.meta.env.DEV ? (
            <form onSubmit={localSignIn}>
              <label>관리자 키 <input name="key" type="password" required /></label>
              <button disabled={checking}>로그인</button>
            </form>
          ) : <p>관리자 로그인 설정을 기다리고 있습니다.</p>}
          <p role="status">{checking ? '인증 확인 중…' : status}</p>
          <details className="admin-install">
            <summary>iPhone 홈 화면에 추가</summary>
            <p>Safari에서 공유 메뉴를 열고 ‘홈 화면에 추가’를 탭하세요. ‘웹 앱으로 열기’가 표시되면 켠 상태로 추가하세요. 홈 화면에서 DevHub를 열어 로그인하면 작업대가 열립니다.</p>
          </details>
        </section>
      )}
    </main>
  )
}
