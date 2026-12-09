import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { UserManager } from 'oidc-client-ts'
import { ApiError, getTasks, labels, sendTask } from './api'
import { finishLogin, oidc } from './oidc'
import { usePolling } from './usePolling'

const speakers = { user: '나', assistant: 'Hermes', system: '시스템' }

export default function Workroom() {
  return (
    <main>
      <h1>비서 작업실</h1>
      {oidc ? <OidcLogin manager={oidc} /> : import.meta.env.DEV ? <LocalLogin /> : (
        <p role="status">작업실 로그인 설정을 기다리고 있습니다.</p>
      )}
    </main>
  )
}

function OidcLogin({ manager }: { manager: UserManager }) {
  const [token, setToken] = useState('')
  const [status, setStatus] = useState('')
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    const expired = () => {
      setToken('')
      setStatus('세션이 만료됐습니다. 다시 로그인해 주세요.')
    }
    const removeListener = manager.events.addAccessTokenExpired(expired)

    async function load() {
      try {
        const user = await finishLogin(manager)
        if (user && !user.expired && !controller.signal.aborted) {
          await getTasks(user.access_token, controller.signal)
          if (!controller.signal.aborted) setToken(user.access_token)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          await manager.removeUser()
          setStatus(error instanceof ApiError && error.status === 403
            ? '소유자 계정으로 로그인해 주세요.' : '로그인 연결을 확인해 주세요.')
        }
      } finally {
        if (!controller.signal.aborted) setChecking(false)
      }
    }

    void load()
    return () => {
      controller.abort()
      removeListener()
    }
  }, [manager])

  async function signIn() {
    setChecking(true)
    try {
      await manager.signinRedirect()
    } catch {
      setStatus('로그인 서버에 연결할 수 없습니다.')
      setChecking(false)
    }
  }

  function logout() {
    setToken('')
    void manager.removeUser()
  }

  if (token) return <Conversation token={token} logout={logout} />

  return (
    <section className="panel">
      <button type="button" disabled={checking} onClick={() => void signIn()}>소유자 로그인</button>
      <p role="status">{checking ? '로그인 확인 중…' : status}</p>
    </section>
  )
}

function LocalLogin() {
  const [token, setToken] = useState('')
  const [status, setStatus] = useState('')
  const [signingIn, setSigningIn] = useState(false)

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const key = String(new FormData(form).get('key') ?? '').trim()
    form.reset()
    setSigningIn(true)
    try {
      await getTasks(key)
      setToken(key)
      setStatus('')
    } catch {
      setStatus('소유자 키와 서버 연결을 확인하세요.')
    } finally {
      setSigningIn(false)
    }
  }

  return (
    <>
      {token ? (
        <Conversation token={token} logout={() => setToken('')} />
      ) : (
        <form className="panel login" onSubmit={signIn}>
          <label>소유자 키 <input name="key" type="password" required /></label>
          <button disabled={signingIn}>로그인</button>
          <p role="status">{status}</p>
        </form>
      )}
    </>
  )
}

function Conversation({ token, logout }: { token: string; logout: () => void }) {
  const [selected, setSelected] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState('')
  const [sending, setSending] = useState(false)
  const [revision, setRevision] = useState(0)
  const load = useCallback((signal: AbortSignal) => getTasks(token, signal), [token])
  const { data, error } = usePolling(load, revision)
  const active = data?.find(task => task.id === selected)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.trim()) return
    setSending(true)
    try {
      const { id } = await sendTask(token, selected, draft)
      setSelected(id)
      setDraft('')
      setStatus('전송했습니다.')
      setRevision(current => current + 1)
    } catch (error) {
      setStatus(error instanceof ApiError && error.status === 409
        ? '진행 중인 응답을 기다려 주세요.' : '전송에 실패했습니다.')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <button type="button" className="secondary" onClick={logout}>로그아웃</button>
      <form className="panel" onSubmit={submit}>
        <label>
          대화
          <select value={selected ?? ''} disabled={sending} onChange={event => setSelected(Number(event.target.value) || null)}>
            <option value="">새 작업</option>
            {selected !== null && !active && <option value={selected}>#{selected} · 불러오는 중</option>}
            {data?.map(task => <option key={task.id} value={task.id}>#{task.id} · {labels[task.state]}</option>)}
          </select>
        </label>
        <label>
          메시지
          <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={4} required />
        </label>
        <button disabled={sending || active?.state === 'running'}>보내기</button>
        <p role="status">{status || (error ? '작업 목록을 불러오지 못했습니다.' : '')}</p>
      </form>
      {active && (
        <section className="panel" aria-label="선택한 대화">
          <h2>#{active.id} · {labels[active.state]}</h2>
          {active.messages?.map((message, index) => (
            <div className="message" key={index}>
              <strong>{speakers[message.role]}</strong>
              <p>{message.content}</p>
            </div>
          ))}
        </section>
      )}
    </>
  )
}
