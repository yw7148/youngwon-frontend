import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { askModel, fields, loadConfirmed, promiseTitle, saveConfirmed } from './promise-model'
import type { Confirmed, Draft, Edits, FieldKey, Turn } from './promise-model'
import './promise.css'

type Availability = 'checking' | 'ready' | 'unconfigured' | 'unavailable'
const maxTurns = 10
const timeFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })

export function UserPromise() {
  const [turns, setTurns] = useState<Turn[]>([])
  const [input, setInput] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [edits, setEdits] = useState<Edits>({})
  const [remaining, setRemaining] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [availability, setAvailability] = useState<Availability>('checking')
  const [statusAttempt, setStatusAttempt] = useState(0)
  const [library, setLibrary] = useState(() => {
    try { return { records: loadConfirmed(), error: '' } }
    catch { return { records: [] as Confirmed[], error: '브라우저 저장소를 사용할 수 없습니다.' } }
  })
  const [selected, setSelected] = useState<Confirmed | null>(null)
  const [discard, setDiscard] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')
  const composer = useRef<HTMLTextAreaElement>(null)
  const inFlight = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/user-promise', { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) })
      .then(async response => {
        if (!response.ok) throw new Error('status')
        const data = await response.json()
        if (typeof data.configured !== 'boolean') throw new Error('status')
        if (!controller.signal.aborted) setAvailability(data.configured ? 'ready' : 'unconfigured')
      })
      .catch(() => { if (!controller.signal.aborted) setAvailability('unavailable') })
    return () => controller.abort()
  }, [statusAttempt])

  useEffect(() => {
    const refresh = () => {
      try { setLibrary({ records: loadConfirmed(), error: '' }) }
      catch { setLibrary(previous => ({ ...previous, error: '브라우저 저장소를 사용할 수 없습니다.' })) }
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])

  async function sendAnswer(event: FormEvent) {
    event.preventDefault()
    const answer = input.trim()
    if (!answer || inFlight.current || availability !== 'ready' || turns.length >= maxTurns) return
    inFlight.current = true
    setPending(true)
    setError('')
    try {
      const result = await askModel([...turns, { answer, question: '' }], edits)
      setTurns(previous => [...previous, { answer, question: result.question }])
      setDraft(result.draft)
      setRemaining(result.remaining)
      setInput('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI 요청을 처리하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      inFlight.current = false
      setPending(false)
      requestAnimationFrame(() => composer.current?.focus())
    }
  }

  function reset() {
    setSelected(null)
    setTurns([])
    setInput('')
    setDraft(null)
    setEdits({})
    setRemaining([])
    setError('')
    setSaveMessage('')
    setDiscard(false)
  }

  function newConversation() {
    if (turns.length || input.trim()) setDiscard(true)
    else reset()
  }

  function editField(key: FieldKey, value: string) {
    setEdits(previous => ({ ...previous, [key]: value }))
    setSaveMessage('')
  }

  function confirm() {
    if (!draft || pending || !readyToConfirm) return
    const values = Object.fromEntries(fields.map(([key]) => [key, (edits[key] ?? draft[key].value).trim()])) as Confirmed['values']
    try {
      const record = saveConfirmed(turns[0].answer, values)
      setLibrary(previous => ({ records: [record, ...previous.records], error: '' }))
      reset()
      setSelected(record)
      setSaveMessage('확정한 약속을 이 브라우저에 저장했습니다.')
    } catch {
      setSaveMessage('저장에 실패했습니다. 화면의 초안은 그대로 유지됩니다. 브라우저 저장 공간과 설정을 확인해 주세요.')
    }
  }

  const readyToConfirm = Boolean(draft && fields.every(([key]) => (edits[key] ?? draft[key].value).trim()))
  const statusText = {
    checking: 'AI 연결 확인 중',
    ready: 'AI 연결 설정 완료',
    unconfigured: 'AI 모델 미설정',
    unavailable: 'AI 연결 상태를 확인할 수 없음',
  }[availability]
  return (
    <main id="main" tabIndex={-1} className="promise-page">
      <div className="promise-intro">
        <div>
          <a className="promise-back" href="/">← DevHub 홈</a>
          <p className="eyebrow"><span className="dot"/> PRODUCT DISCOVERY / 01</p>
          <h1>{promiseTitle}</h1>
          <p>막연한 아이디어에서 시작해, 한 사람에게 약속할 수 있는 변화를 발견해 보세요.</p>
        </div>
        <div className="promise-status">
          <span className={'connection-pill ' + (availability === 'ready' ? 'connected' : '')} role="status">{statusText}</span>
          <button className="promise-secondary" disabled={pending} onClick={newConversation}>+ 새 대화</button>
        </div>
      </div>
      {discard && <div className="promise-notice" role="alert">
        <p>아직 확정하지 않은 대화는 사라집니다. 이미 저장한 약속은 유지됩니다.</p>
        <button onClick={reset}>새 대화 시작</button>
        <button className="promise-secondary" onClick={() => setDiscard(false)}>취소</button>
      </div>}
      {availability !== 'ready' && availability !== 'checking' && (
        <div className="promise-notice">
          <p>{availability === 'unconfigured' ? '아직 서버에 전용 AI 모델이 연결되지 않았습니다. 임시 답변을 만들지 않으며, 저장한 약속은 열 수 있습니다.' : 'AI 연결 상태를 확인하지 못했습니다. 다시 확인해 주세요.'}</p>
          <button className="promise-secondary" onClick={() => { setAvailability('checking'); setStatusAttempt(n => n + 1) }}>연결 다시 확인</button>
        </div>
      )}
      <div className="promise-layout">
        <section className="promise-conversation" aria-label="AI 인터뷰">
          <div className="promise-panel-head"><span>01 / DISCOVER</span><h2>대화로 발견하기</h2><p>AI가 지금 가장 중요한 질문을 하나씩 건넵니다.</p></div>
          <div className="promise-thread" role="log" aria-live="polite">
            {selected ? (
              <div className="promise-welcome">
                <span className="promise-avatar" aria-hidden="true">✓</span>
                <h3>확정해 둔 아이디어</h3>
                <p>{selected.idea}</p>
                <p>오른쪽의 약속은 저장 당시 그대로입니다. 새로운 대화가 저장한 내용을 바꾸지 않습니다.</p>
                <button className="promise-secondary" onClick={() => { setSelected(null); setSaveMessage('') }}>{turns.length || input.trim() ? '진행 중 대화로 돌아가기' : '대화 시작 화면으로'}</button>
              </div>
            ) : turns.length === 0 ? (
              <div className="promise-welcome">
                <span className="promise-avatar" aria-hidden="true">✳</span>
                <h3>어떤 제품을 만들고 싶나요?</h3>
                <p>완성된 기획서일 필요는 없어요. 지금 떠오른 한 줄이면 충분합니다.</p>
                <div className="promise-examples"><span>예시 아이디어</span>
                  {['동네 가게의 남은 재고를 필요한 사람과 연결하기', '혼자 일하는 사람이 오늘 할 일을 쉽게 정하도록 돕기'].map(example =>
                    <button key={example} className="promise-example" disabled={pending} onClick={() => { setInput(example); composer.current?.focus() }}>{example} <span aria-hidden="true">↗</span></button>
                  )}
                </div>
              </div>
            ) : turns.map((turn, i) => <div key={i} className="promise-exchange">
              <div className="promise-message user-message"><span>나 · {i === 0 ? '아이디어' : '답변'}</span><p>{turn.answer}</p></div>
              <div className="promise-message assistant-message"><span>✳ AI · {i + 1}번째 질문</span><p>{turn.question}</p></div>
            </div>)}
            {pending && <p className="promise-wait">AI가 답변을 읽고 초안과 다음 질문을 정리하고 있어요…</p>}
          </div>
          {!selected && <form className="promise-composer" onSubmit={sendAnswer}>
            <label htmlFor="promise-answer">{turns.length ? '질문에 답하기' : '한 줄 아이디어'}</label>
            <textarea id="promise-answer" ref={composer} value={input} onChange={e => setInput(e.target.value)} maxLength={1000} rows={3}
              disabled={pending || turns.length >= maxTurns} placeholder={turns.length ? '생각나는 만큼 자유롭게 답해 주세요.' : '예: 바쁜 직장인을 위한 식사 준비 도우미'} />
            {error && <p className="promise-error" role="alert">{error}</p>}
            {turns.length >= maxTurns && <p className="promise-hint">이 대화에서는 최대 {maxTurns}회까지 AI와 대화할 수 있습니다. 초안을 직접 수정해 확정해 주세요.</p>}
            <div className="promise-compose-actions"><span>{input.length}/1000</span>
              <button disabled={pending || availability !== 'ready' || !input.trim() || turns.length >= maxTurns}>{pending ? '응답 기다리는 중…' : error ? '다시 시도' : turns.length ? '답변 보내기 ↑' : '대화 시작 ↑'}</button>
            </div>
            <p className="promise-hint">대화와 수정 내용은 AI 제공자에 전송됩니다. 개인·민감 정보는 입력하지 마세요.</p>
          </form>}
        </section>
        <section className="promise-draft" aria-labelledby="promise-draft-title">
          <div className="promise-panel-head"><span>02 / DEFINE</span><h2 id="promise-draft-title">{selected ? '확정된 사용자 약속' : '함께 만든 약속 초안'}</h2>
            <p>{selected ? '다음 검증의 기준으로 사용하세요.' : '대화할 때마다 AI가 갱신합니다. 직접 고친 값은 유지됩니다.'}</p></div>
          {selected && <div className="promise-confirmed-meta"><span>✓ 확정 완료 · {timeFormat.format(new Date(selected.created))}</span><p>{selected.idea}</p>
          </div>}
          <div className="promise-fields">
            {fields.map(([key, label, hint], i) => {
              const field = draft?.[key]
              const edited = Object.hasOwn(edits, key)
              return <div className="promise-field" key={key}>
                <div className="promise-field-label"><span>0{i + 1}</span>{field && !selected ? <label htmlFor={'promise-' + key}>{label}</label> : <span>{label}</span>}</div>
                {selected ? <p className="confirmed-value" id={'promise-' + key}>{selected.values[key]}</p> : field ? <>
                  <textarea id={'promise-' + key} rows={2} maxLength={600} disabled={pending} value={edits[key] ?? field.value} onChange={e => editField(key, e.target.value)} placeholder="아직 확인되지 않음" />
                  {edited ? <div className="promise-evidence"><span className="promise-badge direct">직접 수정 · 유지</span><button className="promise-text-button" disabled={pending} onClick={() => setEdits(previous => { const next = { ...previous }; delete next[key]; return next })}>AI 초안으로 되돌리기</button></div> :
                    <div className="promise-evidence">
                      {field.evidence.length > 0 && <><span className="promise-badge">사용자 발언 근거</span>{field.evidence.map((quote, index) => <blockquote key={index}>“{quote}”</blockquote>)}</>}
                      {(field.assumption || (!field.evidence.length && field.value)) && <p className="promise-assumption"><span>AI 가설</span> {field.assumption || '아직 사용자 발언으로 확인되지 않았습니다.'}</p>}
                      {!field.value && !field.assumption && <span className="promise-hint">아직 불분명한 항목</span>}
                      {field.value && <span className="promise-hint">AI가 정리한 초안 · 확정 전 확인 필요</span>}
                    </div>}
                </> : <p className="promise-placeholder" id={'promise-' + key}>{hint}</p>}
              </div>
            })}
          </div>
          {!selected && remaining.length > 0 && <div className="promise-remaining"><h3>다음에 확인할 것</h3><ul>{remaining.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
          <div className="promise-confirm">
            {!selected && <><p>네 항목을 직접 검토하고 확정하면 다음 검증의 기준으로 보관합니다. 확정은 가설에 대한 결정이지 검증 완료를 뜻하지 않습니다.</p>
              <button disabled={!readyToConfirm || pending} onClick={confirm}>이 약속 확정하고 저장하기 ✓</button></>}
            {saveMessage && <p role="status" className={selected ? "promise-save-message" : "promise-error"}>{saveMessage}</p>}
          </div>
        </section>
      </div>
      <section className="promise-library" aria-labelledby="promise-library-title">
        <div><span className="eyebrow">03 / KEEP</span><h2 id="promise-library-title">확정한 약속 <span>{library.records.length}</span></h2>
          <p>확정본만 이 브라우저에 저장합니다. 서버 동기화는 없으며, 브라우저 데이터를 지우면 삭제됩니다. 미확정 대화는 새로고침 시 사라집니다.</p></div>
        {library.error && <p className="promise-error" role="alert">{library.error}</p>}
        {library.records.length ? <ul>{library.records.map(record => <li key={record.id}>
          <button className="promise-saved" aria-pressed={selected?.id === record.id} disabled={pending} onClick={() => { setSelected(record); setSaveMessage(''); document.getElementById('promise-draft-title')?.scrollIntoView({ block: 'start' }) }}>
            <span>확정 · {timeFormat.format(new Date(record.created))}</span><strong>{record.idea}</strong><span>{record.values.change}</span><b aria-hidden="true">↗</b>
          </button></li>)}</ul> : <p className="promise-empty">아직 확정된 약속이 없어요. 첫 아이디어로 대화를 시작해 보세요.</p>}
      </section>
    </main>
  )
}
