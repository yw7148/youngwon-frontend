import type { ScrumPosition, WorkroomAccess } from '../src/workroom-session'
import { ArrowUpRightIcon, CalendarDaysIcon, LockKeyholeIcon, RefreshCwIcon, XIcon } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { PrivateNote, Task, TaskId } from '../src/api-contract'
import { openScrum, retryWorkshopJob, saveScrumDecision, saveWorkshopSettings } from './api'
import { Opinion, preparing, State, useRequestKey } from './Colleagues'
import type { Workshop, WorkshopDecision, WorkshopScrum, WorkshopSettings } from './workshop-contract'

const actions = { decide: '결정', defer: '보류', start: '작업 시작' }
type Agenda = WorkshopScrum['items'][number]

export function pendingAgendaCount(scrum: WorkshopScrum) {
  return preparing(scrum.status) ? 0 : scrum.items.filter(item => !item.decision).length
}

function Schedule({ access, settings, saved, onError, busy, setBusy }: {
  access: WorkroomAccess; settings: WorkshopSettings; saved: (settings: WorkshopSettings) => void
  onError: (error: unknown) => string; busy: boolean; setBusy: (value: boolean) => void
}) {
  const [enabled, setEnabled] = useState(settings.enabled)
  const [time, setTime] = useState(settings.time)
  const [status, setStatus] = useState('')

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setStatus('')
    try {
      const next = await saveWorkshopSettings(access, { enabled, time })
      setEnabled(next.enabled); setTime(next.time); saved(next); setStatus('스크럼 일정을 저장했습니다.')
    } catch (error) { setStatus(onError(error)) }
    finally { setBusy(false) }
  }

  return (
    <details className="scrum-settings">
      <summary>스크럼 일정 설정</summary>
      <form className="scrum-settings-form" onSubmit={save}>
        <label className="scrum-checkbox"><input type="checkbox" checked={enabled} disabled={busy} onChange={event => setEnabled(event.target.checked)} /> 매일 안건이 있을 때 준비</label>
        <label>시각 (한국 시간)<input type="time" required value={time} disabled={busy} onChange={event => setTime(event.target.value)} /></label>
        <button type="submit" disabled={busy || (enabled === settings.enabled && time === settings.time)}>일정 저장</button>
        <p role="status">{status}</p>
      </form>
    </details>
  )
}

function DecisionForm({ item, tasks, taskTitle, busy, save, openTask }: {
  item: Agenda; tasks: Task<TaskId>[]; taskTitle: (task: Task<TaskId>) => string; busy: boolean
  save: (action: WorkshopDecision['action'], text: string, requestId: string, task?: TaskId | null) => Promise<string | undefined>
  openTask: (id: TaskId) => void
}) {
  const [action, setAction] = useState<WorkshopDecision['action'] | null>(null)
  const [text, setText] = useState('')
  const [target, setTarget] = useState('')
  const [status, setStatus] = useState('')
  const request = useRequestKey()
  const input = useRef<HTMLTextAreaElement>(null)
  const firstAction = useRef<HTMLButtonElement>(null)
  const decisionRecord = useRef<HTMLDivElement>(null)
  const wasEditing = useRef(false)
  const decision = item.decision
  const taskId = decision?.taskId
  const linkedTask = tasks.find(task => task.id === taskId)

  useLayoutEffect(() => {
    if (action) input.current?.focus()
    else if (wasEditing.current) (decisionRecord.current ?? firstAction.current)?.focus()
    wasEditing.current = Boolean(action)
  }, [action])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!action || !text.trim() || busy) return
    const task = action === 'start' ? tasks.find(task => String(task.id) === target)?.id ?? null : undefined
    const error = await save(action, text.trim(), request.for(JSON.stringify([action, text.trim(), target])), task)
    if (error) { setStatus(error); return }
    request.clear()
    setStatus(actions[action] + ' 기록을 저장했습니다.')
    setAction(null); setText(''); setTarget('')
  }

  return (
    <div className="agenda-actions">
      {decision && <div className="agenda-decision" tabIndex={-1} ref={decisionRecord}>
        <strong>{decision.action === 'start' ? '작업 시작됨' : actions[decision.action] + ' 기록'}</strong>
        <p>{decision.text}</p>
        {taskId != null && <button type="button" className="secondary" disabled={busy} onClick={() => openTask(taskId)}>
          {linkedTask ? taskTitle(linkedTask) : '작업 #' + taskId} 열기 <ArrowUpRightIcon aria-hidden="true" />
        </button>}
      </div>}
      {(!decision || decision.action === 'defer') && (action ? (
        <form className="stack-form" onSubmit={submit}>
          <label>{action === 'start' ? 'Hermes에게 보낼 작업 지시' : action === 'defer' ? '보류할 이유' : '결정 내용'}
            <textarea ref={input} rows={3} required maxLength={4000} value={text} disabled={busy}
              placeholder={action === 'start' ? '먼저 확인하거나 진행할 일을 적어 주세요.' : undefined}
              onChange={event => setText(event.target.value)} />
          </label>
          {action === 'start' && <label>연결할 작업<select value={target} disabled={busy} onChange={event => setTarget(event.target.value)}>
            <option value="">새 작업으로 시작</option>
            {tasks.map(task => <option key={String(task.id)} value={String(task.id)} disabled={task.state === 'running'}>
              {taskTitle(task)}{task.state === 'running' ? ' · 진행 중' : ''}
            </option>)}
          </select></label>}
          <div className="button-row">
            <button disabled={busy || !text.trim() || (action === 'start' && !!target && !tasks.some(task => String(task.id) === target && task.state !== 'running'))}>
              {action === 'start' ? 'Hermes 작업 시작' : actions[action] + ' 저장'}
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setAction(null)}>취소</button>
          </div>
        </form>
      ) : (
        <div className="button-row">
          <button ref={firstAction} type="button" className="secondary" disabled={busy} onClick={() => setAction('decide')}>결정</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setAction('defer')}>보류</button>
          <button type="button" disabled={busy} onClick={() => setAction('start')}>작업 시작</button>
        </div>
      ))}
      <p role="status">{status}</p>
    </div>
  )
}

export function readScrumPosition(root: HTMLElement): ScrumPosition | undefined {
  const dialog = root.querySelector<HTMLDialogElement>('.scrum-detail[open]')
  if (!dialog?.dataset.scrumId) return
  const top = dialog.getBoundingClientRect().top
  const agenda = [...dialog.querySelectorAll<HTMLElement>('[data-agenda-id]')]
    .find(item => item.getBoundingClientRect().bottom > top)
  return {
    scrumId: dialog.dataset.scrumId,
    scrollTop: dialog.scrollTop,
    agendaId: agenda?.dataset.agendaId,
    agendaOffset: agenda && agenda.getBoundingClientRect().top - top,
  }
}

export function Scrum({ access, position, workshop, hasError, tasks, notes, selectedId, select, taskTitle, saveSettings, updateScrum, openNote, openTask, startTask, close, refresh, onError }: {
  access: WorkroomAccess; workshop?: Workshop; hasError: boolean; tasks: Task<TaskId>[]; notes: PrivateNote<TaskId>[]
  position?: ScrumPosition
  selectedId: string; select: (id: string) => void
  taskTitle: (task: Task<TaskId>) => string
  saveSettings: (settings: WorkshopSettings) => void; updateScrum: (scrum: WorkshopScrum) => void
  openNote: (id: TaskId) => void; openTask: (id: TaskId) => void; startTask: (id: TaskId, text: string) => void
  close: () => void; refresh: () => void; onError: (error: unknown) => string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const restored = useRef(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const openKey = useRequestKey()
  const retryKey = useRequestKey()
  const scrum = workshop?.scrums.find(entry => entry.id === selectedId) ?? workshop?.scrums[0]
  const canPrepare = Boolean(workshop?.available && !hasError)
  const pendingCount = scrum ? pendingAgendaCount(scrum) : 0

  useLayoutEffect(() => {
    dialog.current?.showModal()
    heading.current?.focus()
  }, [])

  useLayoutEffect(() => {
    const element = dialog.current
    if (!position || !element || position.scrumId !== scrum?.id || restored.current) return
    restored.current = true
    const agenda = [...element.querySelectorAll<HTMLElement>('[data-agenda-id]')]
      .find(item => item.dataset.agendaId === position.agendaId)
    element.scrollTop = agenda && position.agendaOffset !== undefined
      ? agenda.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop - position.agendaOffset
      : position.scrollTop
  }, [position, scrum?.id])

  function dismiss() { dialog.current?.close(); close() }

  async function openNow() {
    setBusy(true); setStatus('')
    try {
      const result = await openScrum(access, openKey.for('open')); openKey.clear()
      if (result) { updateScrum(result); select(result.id) }
      setStatus(result ? '스크럼을 열었습니다.' : '지금 준비할 안건이 없습니다.')
      refresh()
    } catch (error) { setStatus(onError(error)) }
    finally { setBusy(false) }
  }

  async function retry(current: WorkshopScrum) {
    setBusy(true); setStatus('')
    try {
      await retryWorkshopJob(access, current.jobId, retryKey.for(current.jobId)); retryKey.clear()
      updateScrum({ ...current, status: 'queued' }); refresh()
      setStatus('스크럼 준비를 다시 요청했습니다.')
    } catch (error) { setStatus(onError(error)) }
    finally { setBusy(false) }
  }

  async function decide(current: WorkshopScrum, note: TaskId, action: WorkshopDecision['action'], text: string, requestId: string, task?: TaskId | null) {
    setBusy(true); setStatus('')
    try {
      const decision = await saveScrumDecision(access, current.id, note, { action, text, task, requestId })
      updateScrum({ ...current, items: current.items.map(entry => entry.noteId === note ? { ...entry, decision } : entry) })
      refresh()
      if (decision.taskId !== null) startTask(decision.taskId, decision.text)
    } catch (error) {
      return onError(error)
    } finally { setBusy(false) }
  }

  return (
    <dialog ref={dialog} className="work-detail scrum-detail" data-scrum-id={scrum?.id} aria-labelledby="scrum-heading" onCancel={event => { event.preventDefault(); if (!busy) dismiss() }} onClick={event => { if (event.target === event.currentTarget && !busy) dismiss() }}>
      <article className="work-detail-body">
        <div className="detail-top"><p><LockKeyholeIcon aria-hidden="true" /> 나만 보는 작업실</p><button className="detail-close" aria-label="스크럼 닫기" type="button" disabled={busy} onClick={dismiss}><XIcon aria-hidden="true" /></button></div>
        <h2 ref={heading} tabIndex={-1} id="scrum-heading">비공개 스크럼</h2>
        {hasError && <div className="thread-notice">스크럼을 불러오지 못했습니다. <button className="secondary" type="button" onClick={refresh}>다시 불러오기</button></div>}
        {!workshop && !hasError && <p className="helper" role="status">스크럼을 불러오는 중…</p>}
        {workshop && !workshop.available && <p className="helper">현재 새 스크럼을 준비할 수 없습니다.</p>}
        {workshop && !scrum && <p className="scrum-empty">준비된 스크럼이 없습니다.</p>}
        {scrum && (
          <>
            <div className="scrum-record-header">
              <label>스크럼 날짜<select value={scrum.id} disabled={busy} onChange={event => { select(event.target.value); setStatus('') }}>
                {workshop?.scrums.map(entry => <option key={entry.id} value={entry.id}>{entry.date}</option>)}
              </select></label>
              <State value={scrum.status} />
              {scrum.status === 'failed' && canPrepare && <button type="button" className="secondary" disabled={busy} onClick={() => void retry(scrum)}><RefreshCwIcon aria-hidden="true" /> 스크럼 다시 준비</button>}
            </div>
            {preparing(scrum.status) && <p className="helper" role="status">동료들이 안건을 검토하고 있습니다.</p>}
            {scrum.status === 'failed' && <p className="helper">모든 발언을 준비하지 못했습니다. 도착한 발언과 원본 메모를 볼 수 있어요.</p>}
            {!scrum.items.length && <p className="scrum-empty">이 스크럼에 남아 있는 안건이 없습니다.</p>}
            {pendingCount > 0 && <p className="agenda-pending">결정 대기 {pendingCount}건</p>}
            <ol className="scrum-agenda">
              {[...scrum.items].sort((a, b) => Number(Boolean(a.decision)) - Number(Boolean(b.decision))).map(item => {
                const memo = notes.find(note => note.id === item.noteId)?.memo
                return <li key={scrum.id + item.noteId} className="agenda-item" data-agenda-id={String(item.noteId)}>
                  <div className="section-heading">
                    <h3>{memo?.trim().split('\n')[0].slice(0, 120) || '메모 #' + item.noteId}</h3>
                    <button type="button" className="secondary" disabled={busy} onClick={() => openNote(item.noteId)}>원본 메모 <ArrowUpRightIcon aria-hidden="true" /></button>
                  </div>
                  {item.messages.length > 0 ? <ol className="colleague-opinions" aria-label="동료 의견">{item.messages.map(message => <Opinion key={message.id} message={message} />)}</ol>
                    : <p className="helper">도착한 스크럼 발언이 없습니다.</p>}
                  {!preparing(scrum.status) && <DecisionForm item={item} tasks={tasks} taskTitle={taskTitle} busy={busy}
                    save={(action, text, requestId, task) => decide(scrum, item.noteId, action, text, requestId, task)}
                    openTask={openTask} />}
                </li>
              })}
            </ol>
          </>
        )}
        <div className="scrum-tools">
          {workshop && <Schedule access={access} settings={workshop.settings} saved={saveSettings} onError={onError} busy={busy} setBusy={setBusy} />}
          <button type="button" className="secondary" disabled={busy || !canPrepare} onClick={() => void openNow()}><CalendarDaysIcon aria-hidden="true" /> 지금 열기</button>
        </div>
        <p role="status">{status}</p>
      </article>
    </dialog>
  )
}
