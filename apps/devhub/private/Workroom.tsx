import { useCallback, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, getTasks, labels, sendTask } from './api'
import { usePolling } from './usePolling'

const speakers = { user: '나', assistant: 'Hermes', system: '시스템' }

export function Conversation({ token, logout }: { token: string; logout: () => void }) {
  const [selected, setSelected] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState('')
  const [sending, setSending] = useState(false)
  const [revision, setRevision] = useState(0)
  const load = useCallback((signal: AbortSignal) => getTasks(token, signal).catch(error => {
    if (!signal.aborted && error instanceof ApiError && [401, 403].includes(error.status)) logout()
    throw error
  }), [token, logout])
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
      if (error instanceof ApiError && [401, 403].includes(error.status)) { logout(); return }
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
