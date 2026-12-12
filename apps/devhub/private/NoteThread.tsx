import { ArrowUpRightIcon, MessagesSquareIcon, RefreshCwIcon, SendIcon } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { TaskId } from '../src/api-contract'
import { askColleagues, getThread, markThreadRead, retryWorkshopJob } from './api'
import { colleagues, Opinion, preparing, roles, State, useRequestKey } from './Colleagues'
import { usePolling } from './usePolling'
import type { ColleagueRole } from './workshop-contract'

export type WorkshopErrors = {
  onError: (error: unknown) => string
  authFailure: (signal: AbortSignal, error: unknown) => never
}

export type RelatedTask = { id: TaskId; title: string; state?: string }

export function NoteThread({ token, note, focusMessage, available, revision, refresh, busy, setBusy, tasks, openMemo, openTask, onError, authFailure }: WorkshopErrors & {
  token: string; note: TaskId; available: boolean; revision: number; refresh: () => void
  focusMessage?: string
  busy: boolean; setBusy: (busy: boolean) => void; tasks: RelatedTask[]; openMemo: () => void; openTask: (id: TaskId) => void
}) {
  const load = useCallback((signal: AbortSignal) => getThread(token, note, signal).catch(error => authFailure(signal, error)), [token, note, authFailure])
  const { data, error, update } = usePolling(load, revision)
  const [text, setText] = useState('')
  const [role, setRole] = useState<ColleagueRole | ''>('')
  const [status, setStatus] = useState('')
  const askKey = useRequestKey()
  const retryKey = useRequestKey()
  const threadHeading = useRef<HTMLHeadingElement>(null)
  const opinionTarget = useRef<HTMLLIElement>(null)
  const focusedMessage = useRef<string>(undefined)
  const questionField = useRef<HTMLTextAreaElement>(null)
  const pending = preparing(data?.status)
  const latest = data?.messages.at(-1)
  const hasOpinion = data?.messages.some(message => message.author !== 'owner')
  const failedJob = data?.status === 'failed' ? data.jobId : null

  useLayoutEffect(() => {
    if (!focusMessage || focusedMessage.current === focusMessage || (!data && !error)) return
    focusedMessage.current = focusMessage
    const target = opinionTarget.current ?? threadHeading.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'center' })
  }, [data, error, focusMessage])

  function reply(author: ColleagueRole) {
    setRole(author)
    questionField.current?.focus()
  }

  async function ask(event: FormEvent) {
    event.preventDefault()
    const question = text.trim()
    if (!question || !available || busy || pending) return
    setBusy(true); setStatus('')
    try {
      const next = await askColleagues(token, note, question, askKey.for(role + '\n' + question), role || undefined)
      update(() => next); setText(''); askKey.clear(); refresh()
      setStatus('동료에게 질문을 보냈습니다.')
    } catch (requestError) { setStatus(onError(requestError)) }
    finally { setBusy(false) }
  }

  async function markRead(messageId: string) {
    setBusy(true); setStatus('')
    try {
      await markThreadRead(token, note, messageId)
      refresh()
      setStatus('여기까지 읽음으로 표시했습니다.')
    } catch (requestError) { setStatus(onError(requestError)) }
    finally { setBusy(false) }
  }

  async function retry(job: string) {
    setBusy(true); setStatus('')
    try {
      await retryWorkshopJob(token, job, retryKey.for(job))
      retryKey.clear(); update(current => current ? { ...current, status: 'queued' } : current); refresh()
      setStatus('의견 준비를 다시 요청했습니다.')
    } catch (requestError) { setStatus(onError(requestError)) }
    finally { setBusy(false) }
  }

  return (
    <section className="note-thread" aria-labelledby="note-thread-heading">
      <div className="section-heading">
        <h3 ref={threadHeading} tabIndex={-1} id="note-thread-heading"><MessagesSquareIcon aria-hidden="true" /> 동료 의견과 대화</h3>
        {data && <State value={data.status === 'ready' && !hasOpinion ? 'idle' : data.status} />}
      </div>
      {tasks.length > 0 && <div className="thread-task-list">
        <span>연결된 작업</span>
        {tasks.map(task => <button key={String(task.id)} type="button" className="secondary" disabled={busy} onClick={() => openTask(task.id)}>
          {task.title}{task.state ? ' · ' + task.state : ''}<ArrowUpRightIcon aria-hidden="true" />
        </button>)}
      </div>}
      {Boolean(error) && <div className="thread-notice">대화를 불러오지 못했습니다. <button type="button" className="secondary" onClick={refresh}>다시 불러오기</button></div>}
      {!data && !error && <p className="helper" role="status">이 메모의 동료 의견을 불러오는 중…</p>}
      {data && !hasOpinion && !pending && data.status !== 'failed' && <p className="helper">이 메모에 남긴 동료 의견이 없습니다.</p>}
      {data && data.messages.length > 0 && <ol className="colleague-opinions">{data.messages.map(message => (
        <Opinion key={message.id} message={message} focusRef={message.id === focusMessage ? opinionTarget : undefined}>
          {message.id === focusMessage && message.author !== 'owner' && <div className="opinion-actions">
            <button className="secondary" type="button" onClick={openMemo}>원본 메모 보기</button>
            <button className="secondary" type="button" disabled={!available || !!error || busy}
              onClick={() => reply(message.author as ColleagueRole)}>답장</button>
          </div>}
        </Opinion>
      ))}</ol>}
      {data && data.unread > 0 && latest && (
        <div className="thread-read"><span className="colleague-unread">새 의견 {data.unread}</span>
          <button type="button" className="secondary" disabled={busy} onClick={() => void markRead(latest.id)}>여기까지 읽음</button>
        </div>
      )}
      {data?.status === 'failed' && <div className="thread-notice" role="status">동료 의견을 준비하지 못했습니다.
        {available && failedJob && <button type="button" className="secondary" disabled={busy} onClick={() => void retry(failedJob)}><RefreshCwIcon aria-hidden="true" /> 의견 다시 준비</button>}
      </div>}
      {pending && <p className="helper" role="status">동료 의견을 준비하고 있습니다. 준비되면 이 메모에 표시됩니다.</p>}
      {data && (
        <form className="stack-form colleague-question" onSubmit={ask}>
          <label>대화 상대<select value={role} onChange={event => setRole(event.target.value as ColleagueRole | '')} disabled={!available || !!error || busy}>
            <option value="">함께 논의 · 필요한 동료가 답변</option>
            {roles.map(value => <option key={value} value={value}>{colleagues[value].name} · {colleagues[value].purpose}</option>)}
          </select></label>
          <label>이 메모에 대해 묻기<textarea ref={questionField} rows={2} value={text} required maxLength={4000}
            disabled={!available || !!error || busy} placeholder="어떤 점을 더 살펴볼까요?" onChange={event => setText(event.target.value)} /></label>
          {!available && <p className="helper">현재 새 질문을 보낼 수 없습니다.</p>}
          <button disabled={!available || !!error || busy || pending || !text.trim()}><SendIcon aria-hidden="true" />{role ? colleagues[role].name + '에게 묻기' : '함께 논의하기'}</button>
        </form>
      )}
      <p role="status">{status}</p>
    </section>
  )
}
