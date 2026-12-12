import { SparklesIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { TaskId } from '../src/api-contract'
import { ApiError } from './api'
import { InterviewDraft } from './InterviewDraft'
import { changeNoteInterview, getNoteInterview, interviewFieldKeys } from './interview-api'
import type { InterviewAction, InterviewEdits, InterviewMutation } from './interview-api'
import { usePolling } from './usePolling'

type InterviewProps = { token: string; noteId: TaskId; onError: (error: unknown) => string }
const maxAnswer = 1000
const maxField = 600

function requestError(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401: case 403: return '관리자 세션을 확인해 주세요.'
      case 400: return '답변이나 초안의 입력 내용을 확인해 주세요.'
      case 404: return '이 메모의 인터뷰를 찾을 수 없습니다. 메모와 서버의 연결 상태를 확인해 주세요.'
      case 409: return '다른 화면에서 인터뷰가 변경되었습니다. 최신 상태를 불러온 뒤 다시 시도해 주세요.'
      case 429: return '제품 설계자 호출 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.'
      case 503: return '제품 설계자용 Hermes 연결을 설정해야 합니다.'
    }
  }
  return '인터뷰 연결을 확인하지 못했습니다. 다시 시도해 주세요.'
}

function InterviewPanel({ token, noteId, onError }: InterviewProps) {
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState<InterviewMutation | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const [answer, setAnswer] = useState('')
  const [edits, setEdits] = useState<InterviewEdits>({})
  const operation = useRef<AbortController | null>(null)
  const question = useId()

  useEffect(() => () => operation.current?.abort(), [])
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const result = await getNoteInterview(token, noteId, AbortSignal.any([signal, AbortSignal.timeout(15_000)]))
      if (!signal.aborted) setNeedsRefresh(false)
      return result
    } catch (cause) {
      if (!signal.aborted && cause instanceof ApiError && [401, 403].includes(cause.status)) onError(cause)
      throw cause
    }
  }, [token, noteId, onError])

  const poll = usePolling(busy ? null : load, refresh)
  const interview = poll.data
  const pending = interview?.status === 'queued' || interview?.status === 'running'
  const hasEdits = Object.keys(edits).length > 0
  const blocked = busy || needsRefresh || Boolean(retry) || Boolean(poll.error)
  const canEdit = interview?.status === 'ready' && interview.state === 'draft' && !blocked
  const complete = interview && interviewFieldKeys.every(key => interview.fields[key]?.value.trim())

  async function perform(mutation: InterviewMutation) {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await changeNoteInterview(token, noteId, mutation, AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]))
      if (controller.signal.aborted) return
      poll.update(current => current && current.id === result.id && current.revision > result.revision ? current : result)
      setRetry(null)
      switch (mutation.action.type) {
        case 'answer': setAnswer(''); break
        case 'edit': setEdits({}); setNotice('직접 수정한 초안을 저장했습니다.'); break
        case 'confirm': setNotice('이 메모에 제품 약속을 확정했습니다.'); break
        case 'reopen': setNotice('제품 약속을 다시 편집할 수 있습니다.'); break
      }
    } catch (cause) {
      if (controller.signal.aborted) return
      setRetry(cause instanceof ApiError && ![500, 502, 504].includes(cause.status) ? null : mutation)
      if (cause instanceof ApiError) {
        if ([401, 403].includes(cause.status)) onError(cause)
        if ([404, 409].includes(cause.status)) setNeedsRefresh(true)
      }
      setError(requestError(cause))
    } finally {
      operation.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function act(action: InterviewAction) {
    void perform({
      action,
      requestId: crypto.randomUUID(),
      interview: interview ? { id: interview.id, revision: interview.revision } : undefined,
    })
  }

  function refreshFromServer() {
    setRetry(null)
    setError('')
    setNeedsRefresh(true)
    setRefresh(value => value + 1)
  }

  function submitAnswer(event: FormEvent) {
    event.preventDefault()
    if (canEdit && !hasEdits && interview?.question && answer.trim()) act({ type: 'answer', answer: answer.trim() })
  }

  return (
    <>
      {(error || Boolean(poll.error)) && <p role="alert">{error || requestError(poll.error)}</p>}
      {(needsRefresh || Boolean(poll.error)) && <div className="button-row"><button className="secondary" type="button" disabled={busy} onClick={refreshFromServer}>최신 상태 불러오기</button></div>}
      {retry && <div className="button-row">
        <button className="secondary" type="button" disabled={busy} onClick={() => void perform(retry)}>같은 요청 다시 시도</button>
        <button className="secondary" type="button" disabled={busy} onClick={refreshFromServer}>최신 상태 불러오기</button>
      </div>}
      {interview === undefined && !poll.error && <p role="status">이 메모의 인터뷰를 확인하는 중…</p>}
      {interview === null && <div className="button-row">
        <button type="button" disabled={blocked} onClick={() => act({ type: 'start' })}>{busy ? '질문 요청 중…' : '첫 질문 받기'}</button>
      </div>}
      {interview && (
        <>
          {interview.turns.length > 0 && (
            <details className="earlier-messages">
              <summary>이전 대화 {interview.turns.length}개</summary>
              {interview.turns.map((turn, index) => (
                <div key={index}>
                  <div className="message message--assistant"><strong>제품 설계자</strong><p>{turn.question}</p></div>
                  <div className="message"><strong>나</strong><p>{turn.answer}</p></div>
                </div>
              ))}
            </details>
          )}
          {pending && <p role="status">제품 설계자가 질문과 초안을 정리하고 있습니다…</p>}
          {interview.status === 'failed' && <div className="confirmation">
            <p>제품 설계자 응답을 받지 못했습니다.</p>
            <div className="button-row"><button type="button" disabled={blocked} onClick={() => act({ type: 'retry' })}>마지막 단계 다시 시도</button></div>
          </div>}
          {interview.state === 'draft' && interview.status === 'ready' && interview.question && (
            <form className="stack-form" onSubmit={submitAnswer}>
              <div className="message message--assistant"><strong>제품 설계자의 질문</strong><p id={question}>{interview.question}</p></div>
              <label>질문에 답하기
                <textarea aria-describedby={question} value={answer} rows={3} maxLength={maxAnswer}
                  disabled={!canEdit} onChange={event => setAnswer(event.target.value)} />
              </label>
              <button disabled={!canEdit || !answer.trim() || hasEdits}>답변 보내기</button>
            </form>
          )}
          {(interview.status === 'ready' || interview.state === 'confirmed' ||
            interviewFieldKeys.some(key => interview.fields[key])) && (
            <InterviewDraft fields={interview.fields} edits={edits} confirmed={interview.state === 'confirmed'}
              disabled={!canEdit} maxLength={maxField} onEdit={(key, value) => {
                setEdits(previous => {
                  const next = { ...previous }
                  if (value === (interview.fields[key]?.value ?? '')) delete next[key]
                  else next[key] = value
                  return next
                })
                setNotice('')
              }} />
          )}
          {interview.state === 'confirmed' ? <div className="button-row">
            <button className="secondary" type="button" disabled={blocked} onClick={() => act({ type: 'reopen' })}>편집 다시 열기</button>
          </div> : interview.status === 'ready' && <div className="button-row">
            {hasEdits && <button className="secondary" type="button" disabled={!canEdit}
              onClick={() => act({ type: 'edit', fields: edits })}>초안 수정 저장</button>}
            <button type="button" disabled={!canEdit || hasEdits || !complete} onClick={() => act({ type: 'confirm' })}>제품 약속 확정</button>
          </div>}
          {hasEdits && <p className="helper">초안 수정을 저장하면 다음 답변에서도 유지됩니다.</p>}
          {notice && <p role="status">{notice}</p>}
        </>
      )}
    </>
  )
}

export function ProductDesigner({ token, noteId, onError }: InterviewProps) {
  const [open, setOpen] = useState(false)
  const heading = useId()
  const content = useId()
  return (
    <section className="product-interview" aria-labelledby={heading}>
      <div className="section-heading">
        <h3 id={heading}>제품 설계자</h3>
        <button className="secondary" type="button" aria-expanded={open} aria-controls={content} onClick={() => setOpen(value => !value)}>
          <SparklesIcon aria-hidden="true" /> {open ? '인터뷰 접기' : '제품 설계자와 다듬기'}
        </button>
      </div>
      <div id={content} className="product-interview-content" hidden={!open}>
        {open && <InterviewPanel token={token} noteId={noteId} onError={onError} />}
      </div>
    </section>
  )
}
