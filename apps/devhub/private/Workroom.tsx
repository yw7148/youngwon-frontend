import { ArrowLeftIcon, ArrowUpRightIcon, CheckIcon, FilePlusIcon, LockKeyholeIcon, PlusIcon, RefreshCwIcon, SearchIcon, SendIcon, SparklesIcon, XIcon } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { PrivateNote, PublicNote, PublicationInput, Task, TaskId } from '../src/api-contract'
import { PublishedPaper } from '../src/PublishedPaper'
import { ProductDesigner } from './ProductDesigner'
import { publicLink } from '../src/public-api'
import { ApiError, deleteNote, getNotes, getSummary, getTasks, getWorkshop, labels, publish, saveNote, sendTask, unpublish } from './api'
import type { Source } from './api'
import { ColleagueDesk, NoteOpinion, useRequestKey } from './Colleagues'
import { NoteThread } from './NoteThread'
import type { RelatedTask, WorkshopErrors } from './NoteThread'
import { Scrum } from './Scrum'
import { usePolling } from './usePolling'

const speakers = { user: '나', assistant: 'Hermes', system: '시스템' }
const opinionPreferenceKey = 'devhub.colleague-opinions'
type Selection = (Source & { messageId?: string }) | { kind: 'new'; id: null }
type WorkroomSelection = Selection | { kind: 'scrum'; id: null }
type DeskItem = { source: Source; title: string; excerpt: string; label: string; date: string | null; publication?: PublicNote; search: string }

function short(text: string, limit: number) {
  return text.trim().length > limit ? text.trim().slice(0, limit) + '…' : text.trim()
}

function taskItem(task: Task<TaskId>): DeskItem {
  const first = task.messages?.find(message => message.role === 'user')?.content
  const last = task.messages?.slice().reverse().find(message => message.role === 'assistant' || message.role === 'system')?.content
  return {
    source: { kind: 'tasks', id: task.id },
    title: first ? short(first, 68) : '작업 #' + task.id,
    excerpt: last ? short(last, 160) : '아직 답변이 없습니다.',
    label: labels[task.state], date: task.created, publication: task.publication,
    search: [task.id, ...task.messages?.map(message => message.content) ?? []].join(' '),
  }
}

function noteItem(note: PrivateNote<TaskId>): DeskItem {
  const [first, ...rest] = note.memo.trim().split('\n')
  return {
    source: { kind: 'notes', id: note.id },
    title: short(first, 68), excerpt: short(rest.join('\n') || (first.length > 68 ? first : ''), 160),
    label: '개인 메모', date: note.updatedAt, publication: note.publication, search: note.memo,
  }
}

function dateLabel(value: string | null) {
  return value ? new Date(value).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) : ''
}

function Publication({ token, source, current, refresh, onError, busy, setBusy, onChange }: {
  token: string; source: Source; current?: PublicNote; refresh: () => void
  onChange: (publication?: PublicNote) => void; onError: (error: unknown) => string; busy: boolean; setBusy: (busy: boolean) => void
}) {
  const [published, setPublished] = useState(current)
  const [fields, setFields] = useState<PublicationInput>(() => current
    ? { title: current.title, memo: current.memo, link: current.link }
    : { title: '', memo: '', link: null })
  const [preview, setPreview] = useState(false)
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const editField = useRef<HTMLInputElement>(null)
  const previewHeading = useRef<HTMLParagraphElement>(null)
  const cancelHeading = useRef<HTMLParagraphElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)

  useLayoutEffect(() => {
    if (preview) previewHeading.current?.focus()
    else if (editing) editField.current?.focus()
    else if (confirmCancel) cancelHeading.current?.focus()
    else if (wasEditing.current) editButton.current?.focus()
    wasEditing.current = editing || preview || confirmCancel
  }, [editing, preview, confirmCancel])

  function review(event: FormEvent) {
    event.preventDefault()
    if (!fields.title.trim() || !fields.memo.trim()) { setStatus('공개 제목과 메모를 입력해 주세요.'); return }
    if (fields.link?.trim() && !publicLink(fields.link.trim())) { setStatus('공개 링크는 누구나 접근 가능한 HTTPS 주소를 입력해 주세요.'); return }
    setFields({ title: fields.title.trim(), memo: fields.memo.trim(), link: fields.link?.trim() || null })
    setStatus('')
    setPreview(true)
  }

  async function commit() {
    setBusy(true)
    try {
      const saved = await publish(token, source, fields)
      setPublished(saved); onChange(saved)
      setPreview(false); setEditing(false); setStatus('공개 홈에 게시했습니다.'); refresh()
    } catch (error) { setStatus(onError(error)) }
    finally { setBusy(false) }
  }

  async function cancelPublication() {
    setBusy(true)
    try {
      await unpublish(token, source)
      setPublished(undefined); onChange(undefined); setConfirmCancel(false); setEditing(false); setPreview(false)
      setStatus('게시를 취소했습니다. 비공개 원본은 그대로 남습니다.'); refresh()
    } catch (error) { setStatus(onError(error)) }
    finally { setBusy(false) }
  }

  return (
    <section className="publication" aria-label="공개용 메모">
      <div className="section-heading">
        <h3>공개용 메모</h3>
        <span className="quiet-label">{published ? '게시됨' : '비공개'}</span>
      </div>
      <p className="helper">공개 홈에는 직접 작성한 제목·메모·선택 링크만 표시됩니다. 원본 대화나 메모는 게시되지 않습니다.</p>
      {!editing && !preview && (
        <>
          {published && <div className="publication-preview"><PublishedPaper fields={published} /></div>}
          <div className="button-row">
            <button ref={editButton} className="secondary" type="button" disabled={busy} onClick={() => { setFields(published ? { title: published.title, memo: published.memo, link: published.link } : { title: '', memo: '', link: null }); setEditing(true); setConfirmCancel(false); setStatus('') }}>{published ? '공개 메모 수정' : '공개 메모 작성'}</button>
            {published && <button className="secondary" type="button" disabled={busy} onClick={() => setConfirmCancel(true)}>게시 취소</button>}
          </div>
        </>
      )}
      {confirmCancel && <div className="confirmation"><p ref={cancelHeading} tabIndex={-1}>공개 홈에서 이 메모를 내릴까요?</p><div className="button-row"><button type="button" disabled={busy} onClick={() => void cancelPublication()}>게시 취소 확인</button><button className="secondary" type="button" disabled={busy} onClick={() => setConfirmCancel(false)}>돌아가기</button></div></div>}
      {editing && !preview && (
        <form onSubmit={review} className="stack-form">
          <label>공개 제목<input ref={editField} value={fields.title} maxLength={200} required onChange={e => setFields({ ...fields, title: e.target.value })} /></label>
          <label>공개 메모<textarea value={fields.memo} maxLength={10000} required rows={4} onChange={e => setFields({ ...fields, memo: e.target.value })} /></label>
          <label>공개 링크 (선택)<input type="url" placeholder="https://" value={fields.link ?? ''} maxLength={2048} onChange={e => setFields({ ...fields, link: e.target.value })} /></label>
          <div className="button-row"><button disabled={busy}>공개 미리보기</button><button className="secondary" type="button" disabled={busy} onClick={() => { setEditing(false); setStatus('') }}>닫기</button></div>
        </form>
      )}
      {preview && (
        <div className="confirmation">
          <p ref={previewHeading} tabIndex={-1} className="quiet-label">공개 홈에 나타날 내용</p>
          <div className="publication-preview" aria-label="공개 미리보기"><PublishedPaper fields={fields} /></div>
          {fields.link && <p className="helper">선택한 링크: {fields.link}</p>}
          <p className="helper">이 세 필드가 누구에게나 공개됩니다. 개인 정보와 비공개 링크가 없는지 확인해 주세요.</p>
          <div className="button-row"><button type="button" disabled={busy} onClick={() => void commit()}>{published ? '수정 내용 게시' : '공개 홈에 게시'}</button><button className="secondary" type="button" disabled={busy} onClick={() => setPreview(false)}><ArrowLeftIcon aria-hidden="true" /> 다시 수정</button></div>
        </div>
      )}
      <p role="status">{status}</p>
    </section>
  )
}

function Detail({ selection, task, note, token, close, select, refresh, updateTask, updateNote, removeNote, onError, threadError, available, revision, related, returnToScrum, notesUnavailable }: {
  selection: Selection; task?: Task<TaskId>; note?: PrivateNote<TaskId>; token: string; close: () => void
  select: (selection: Selection) => void; refresh: () => void
  updateTask: (task: Task<TaskId>) => void; updateNote: (note: PrivateNote<TaskId>) => void; removeNote: (id: TaskId) => void
  onError: (error: unknown) => string; threadError: WorkshopErrors
  available: boolean; revision: number; related: RelatedTask[]; returnToScrum?: () => void; notesUnavailable: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const memoField = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState('')
  const [memo, setMemo] = useState(note?.memo ?? '')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useLayoutEffect(() => {
    dialog.current?.showModal()
    heading.current?.focus()
  }, [])

  async function send(event: FormEvent) {
    event.preventDefault()
    if (!draft.trim() || busy || task?.state === 'running') return
    setBusy(true)
    try {
      const { id } = await sendTask(token, selection.kind === 'tasks' ? selection.id : null, draft.trim())
      updateTask({ id, state: 'running', created: task?.created ?? null, publication: task?.publication,
        messages: [...task?.messages ?? [], { task: id, role: 'user', content: draft.trim() }] })
      setDraft(''); setStatus('메시지를 전송했습니다.')
      select({ kind: 'tasks', id }); refresh()
    } catch (error) { setStatus(onError(error)) }
    finally { setBusy(false) }
  }

  async function edit(event: FormEvent) {
    event.preventDefault()
    if (!note || !memo.trim() || busy) return
    setBusy(true)
    try { const saved = await saveNote(token, note.id, memo.trim()); updateNote(saved); setMemo(saved.memo); setStatus('메모를 저장했습니다.'); refresh() }
    catch (error) { setStatus(onError(error)) }
    finally { setBusy(false) }
  }

  async function remove() {
    if (!note) return
    setBusy(true)
    try { await deleteNote(token, note.id); removeNote(note.id); refresh(); dismiss() }
    catch (error) { setStatus(onError(error)) }
    finally { setBusy(false) }
  }

  function dismiss() { dialog.current?.close(); close() }

  const isNote = selection.kind === 'notes'
  const title = selection.kind === 'new' ? '새 작업 시작' : isNote ? note ? noteItem(note).title : '개인 메모' : task ? taskItem(task).title : '작업 #' + selection.id
  return (
    <dialog ref={dialog} className="work-detail" aria-labelledby="work-detail-title" onCancel={event => { event.preventDefault(); if (!busy) dismiss() }} onClick={event => { if (event.target === event.currentTarget && !busy) dismiss() }}>
      <article className="work-detail-body">
        <div className="detail-top"><p><LockKeyholeIcon aria-hidden="true" /> 나만 보는 작업실 {task && '· ' + labels[task.state]}</p><button className="detail-close" aria-label="작업 닫기" type="button" disabled={busy} onClick={dismiss}><XIcon aria-hidden="true" /></button></div>
        {returnToScrum && <button className="secondary" type="button" disabled={busy} onClick={returnToScrum}><ArrowLeftIcon aria-hidden="true" /> 스크럼으로 돌아가기</button>}
        <h2 ref={heading} tabIndex={-1} id="work-detail-title">{title}</h2>
        {isNote ? note ? (
          <>
            <form className="stack-form" onSubmit={edit}>
              <label>메모<textarea ref={memoField} aria-label="메모" value={memo} maxLength={10000} rows={4} required onChange={e => setMemo(e.target.value)} /></label>
              <div className="button-row"><button disabled={busy || !memo.trim() || memo.trim() === note.memo}>메모 저장</button><button className="secondary" type="button" disabled={busy} onClick={() => setConfirmDelete(true)}>삭제</button></div>
              {confirmDelete && <div className="confirmation"><p>이 개인 메모를 삭제할까요? 게시 중이라면 먼저 게시를 취소해 주세요.</p><div className="button-row"><button type="button" disabled={busy} onClick={() => void remove()}>삭제 확인</button><button className="secondary" type="button" onClick={() => setConfirmDelete(false)}>돌아가기</button></div></div>}
            </form>
            <NoteThread token={token} note={note.id} available={available} revision={revision} refresh={refresh} busy={busy} setBusy={setBusy}
              tasks={related} focusMessage={selection.messageId} openMemo={() => memoField.current?.focus()}
              openTask={id => select({ kind: 'tasks', id })} {...threadError} />
          </>
        ) : <p role="status">{notesUnavailable ? '이 메모를 찾을 수 없습니다.' : '메모를 불러오는 중…'}</p> : (
          <>
            {task?.messages?.length ? (
              <section className="conversation" aria-label="선택한 대화">
                <h3>마지막 대화와 결과</h3>
                {task.messages.length > 4 && <details className="earlier-messages"><summary>이전 대화 {task.messages.length - 4}개 펼치기</summary>{task.messages.slice(0, -4).map((message, index) => <div className={`message message--${message.role}`} key={index}><strong>{speakers[message.role]}</strong><p>{message.content}</p></div>)}</details>}
                {task.messages.slice(-4).map((message, index) => <div className={`message message--${message.role}`} key={index}><strong>{speakers[message.role]}</strong><p>{message.content}</p></div>)}
              </section>
            ) : selection.kind === 'tasks' && <p>아직 확인할 대화가 없습니다.</p>}
            <form className="stack-form continue-form" onSubmit={send}>
              <label>{selection.kind === 'new' ? '하고 싶은 작업' : '이어서 쓰기'}<textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder="Hermes에게 요청할 내용을 적어 보세요." rows={4} required /></label>
              <button disabled={busy || task?.state === 'running' || !draft.trim()}><SendIcon aria-hidden="true" /> {task?.state === 'running' ? '응답 대기 중' : '보내기'}</button>
            </form>
          </>
        )}
        <p role="status">{status}</p>
        {isNote && note && <ProductDesigner key={String(note.id)} token={token} noteId={note.id} onError={onError} />}
        {selection.kind !== 'new' && (task || note) && <Publication key={selection.kind + selection.id} token={token} source={selection} current={(task || note)?.publication} refresh={refresh} onError={onError} busy={busy} setBusy={setBusy} onChange={publication => { if (task) updateTask({ ...task, publication }); if (note) updateNote({ ...note, publication }) }} />}
      </article>
    </dialog>
  )
}

export function Conversation({ token, logout }: { token: string; logout: () => void }) {
  const [selected, setSelected] = useState<WorkroomSelection | null>(null)
  const [fromScrum, setFromScrum] = useState(false)
  const [scrumId, setScrumId] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const [quickMemo, setQuickMemo] = useState('')
  const [askOnSave, setAskOnSave] = useState(() => {
    try { return localStorage.getItem(opinionPreferenceKey) !== 'off' }
    catch { return true }
  })
  const noteKey = useRequestKey()
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'tasks' | 'notes'>('all')
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision(current => current + 1), [])
  const onError = useCallback((error: unknown) => {
    if (error instanceof ApiError && [401, 403].includes(error.status)) { logout(); return '세션이 종료되었습니다.' }
    if (error instanceof ApiError && error.status === 409) return '진행 중인 결과를 기다리거나 게시 취소 후 다시 시도해 주세요.'
    if (error instanceof ApiError && error.status === 400) return '입력 내용을 확인해 주세요.'
    return '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.'
  }, [logout])
  const authFailure = useCallback((signal: AbortSignal, error: unknown) => {
    if (!signal.aborted && error instanceof ApiError && [401, 403].includes(error.status)) logout()
    throw error
  }, [logout])
  const onWorkshopError = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 409) return '지금은 저장할 수 없습니다. 진행 상태를 새로고침한 뒤 다시 시도해 주세요.'
    if (error instanceof ApiError && error.status === 429) return '동료 요청이 많습니다. 진행 중인 의견을 기다린 뒤 다시 시도해 주세요.'
    if (error instanceof ApiError && error.status === 503) return '현재 AI 동료를 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.'
    if (error instanceof ApiError && error.status === 404) return '이 항목을 찾을 수 없습니다. 새로고침해 주세요.'
    return onError(error)
  }, [onError])
  const loadTasks = useCallback((signal: AbortSignal) => getTasks(token, signal).catch(error => authFailure(signal, error)), [token, authFailure])
  const loadNotes = useCallback((signal: AbortSignal) => getNotes(token, signal).catch(error => authFailure(signal, error)), [token, authFailure])
  const loadSummary = useCallback((signal: AbortSignal) => getSummary(token, signal).catch(error => authFailure(signal, error)), [token, authFailure])
  const loadWorkshop = useCallback((signal: AbortSignal) => getWorkshop(token, signal).catch(error => authFailure(signal, error)), [token, authFailure])
  const taskResult = usePolling(loadTasks, revision)
  const noteResult = usePolling(loadNotes, revision)
  const summaryResult = usePolling(loadSummary, revision)
  const workshopResult = usePolling(loadWorkshop, revision)
  const workshop = workshopResult.data
  const canAsk = Boolean(workshop?.available && !workshopResult.error)
  const workshopLoading = !workshop && !workshopResult.error
  const tasks = taskResult.data ?? []
  const notes = noteResult.data ?? []
  const noteEntries = notes.map(noteItem)
  const loaded = taskResult.data !== undefined && noteResult.data !== undefined
  const error = taskResult.error || noteResult.error || summaryResult.error
  const activeTask = selected?.kind === 'tasks' ? tasks.find(task => task.id === selected.id) : undefined
  const activeNote = selected?.kind === 'notes' ? notes.find(note => note.id === selected.id) : undefined
  const inbox = new Map(workshop?.inbox.map(item => [item.noteId, item]))
  const related = new Map<TaskId, RelatedTask[]>()
  for (const scrum of workshop?.scrums ?? []) {
    for (const item of scrum.items) {
      const id = item.decision?.taskId
      if (id == null) continue
      const links = related.get(item.noteId) ?? []
      if (links.some(link => link.id === id)) continue
      const task = tasks.find(task => task.id === id)
      related.set(item.noteId, [...links, { id, title: task ? taskItem(task).title : '작업 #' + id, state: task && labels[task.state] }])
    }
  }
  const entries = [...tasks.map(taskItem), ...noteEntries]
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || (b.source.id > a.source.id ? 1 : b.source.id < a.source.id ? -1 : 0))
  const visible = entries.filter(item => (filter === 'all' || item.source.kind === filter) &&
    (item.title + ' ' + item.search).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

  function open(selection: WorkroomSelection, button: HTMLButtonElement) {
    trigger.current = button
    setFromScrum(false)
    if (selection.kind === 'scrum') setScrumId(workshop?.scrums[0]?.id ?? '')
    setSelected(selection)
  }
  function close() {
    setSelected(null)
    requestAnimationFrame(() => {
      const focused = document.activeElement
      if (focused && focused !== document.body && focused !== document.documentElement) return
      if (trigger.current?.isConnected) trigger.current.focus()
      else document.querySelector<HTMLButtonElement>('.new-task')?.focus()
    })
  }

  function updateTask(task: Task<TaskId>) {
    taskResult.update(current => [task, ...(current ?? []).filter(item => item.id !== task.id)])
  }
  function updateNote(note: PrivateNote<TaskId>) {
    noteResult.update(current => [note, ...(current ?? []).filter(item => item.id !== note.id)])
  }
  function removeNote(id: TaskId) {
    noteResult.update(current => (current ?? []).filter(item => item.id !== id))
  }

  function setOpinionPreference(enabled: boolean) {
    setAskOnSave(enabled)
    try { localStorage.setItem(opinionPreferenceKey, enabled ? 'on' : 'off') }
    catch { /* Keep the current choice when browser storage is unavailable. */ }
  }

  async function quickSave(event: FormEvent) {
    event.preventDefault()
    const memo = quickMemo.trim()
    if (!memo || saving || (askOnSave && !canAsk)) return
    setSaving(true)
    try {
      updateNote(await saveNote(token, null, memo, askOnSave ? noteKey.for(memo) : undefined))
      noteKey.clear()
      setQuickMemo('')
      setStatus(askOnSave ? '메모를 저장하고 동료 의견을 요청했습니다.' : '개인 메모에 저장했습니다.')
      setFilter('all'); setQuery(''); refresh()
    } catch (error) { setStatus(onWorkshopError(error)) }
    finally { setSaving(false) }
  }

  function goFromScrum(kind: Source['kind'], id: TaskId) {
    setFromScrum(true)
    setSelected({ kind, id })
  }

  return (
    <>
      <div className="desk-intro work-intro">
        <div><p className="desk-kicker"><LockKeyholeIcon aria-hidden="true" /> DEVHUB / PRIVATE</p><h1>영원의 작업대</h1><p>생각을 붙여 두고, 동료와 살펴보고, 하던 일을 이어 가세요.</p></div>
        <button type="button" className="secondary" onClick={logout}>로그아웃</button>
      </div>
      <div className="work-toolbar">
        <div className="work-counts" aria-label="작업 현황">{summaryResult.data && <><span><span className="running-dot" /> 진행 중 {summaryResult.data.counts.running}</span><span>완료 {summaryResult.data.counts.completed}</span><span>실패 {summaryResult.data.counts.failed}</span><span>중단 {summaryResult.data.counts.interrupted}</span></>}{noteResult.data && <span>개인 메모 {notes.length}</span>}</div>
        <button type="button" className="secondary refresh-button" onClick={refresh}><RefreshCwIcon aria-hidden="true" /> 새로고침</button>
        <button type="button" className="new-task" onClick={event => open({ kind: 'new', id: null }, event.currentTarget)}><PlusIcon aria-hidden="true" /> 새 작업</button>
      </div>
      <ColleagueDesk workshop={workshop} hasError={Boolean(workshopResult.error)}
        noteTitle={id => noteEntries.find(note => note.source.id === id)?.title}
        openOpinion={(id, messageId, button) => open({ kind: 'notes', id, messageId }, button)}
        openScrum={event => open({ kind: 'scrum', id: null }, event.currentTarget)} />
      <div className="work-board">
        <form className="quick-paper" onSubmit={quickSave}>
          <label htmlFor="quick-memo"><FilePlusIcon aria-hidden="true" /> 떠오른 생각</label>
          <textarea id="quick-memo" value={quickMemo} disabled={saving} onChange={e => setQuickMemo(e.target.value)} placeholder="지금 기억해 둘 메모나 아이디어…" rows={3} maxLength={10000} required />
          <fieldset className="quick-choices" aria-label="새 메모에 동료 의견" aria-describedby="quick-consent" disabled={saving}>
            <label><input type="radio" name="quick-opinions" checked={askOnSave} onChange={() => setOpinionPreference(true)} />
              <SparklesIcon aria-hidden="true" /> 동료 의견 받기
            </label>
            <label><input type="radio" name="quick-opinions" checked={!askOnSave} onChange={() => setOpinionPreference(false)} />
              <LockKeyholeIcon aria-hidden="true" /> 나만 기록
            </label>
          </fieldset>
          <div className="quick-footer">
            <p className="quick-consent" id="quick-consent">{!askOnSave ? '새 의견과 스크럼 없이 개인 메모에 붙여 둡니다.'
              : canAsk ? '관련 AI 동료가 이 메모에 먼저 의견을 남길 수 있어요.'
              : workshopLoading ? '동료 상태를 확인하는 중이에요.'
              : '지금은 나만 기록으로 저장할 수 있어요.'}</p>
            <button disabled={saving || !quickMemo.trim() || (askOnSave && !canAsk)}><PlusIcon aria-hidden="true" /> 붙여 두기</button>
          </div>
          <p role="status">{status}</p>
        </form>
        <div className="board-tools">
          <div className="section-heading"><h2>작업과 메모</h2><span className="quiet-label">{entries.length}장</span></div>
          <label className="search-field"><SearchIcon aria-hidden="true" /><input aria-label="작업과 메모 검색" value={query} onChange={e => setQuery(e.target.value)} placeholder="제목, 대화, 메모 검색" /></label>
          <div className="filters" aria-label="작업 종류">{([['all','전체'],['tasks','작업'],['notes','개인 메모']] as const).map(([value,label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div>
        </div>
        {Boolean(error) && <p className="board-status" role="status">작업과 메모를 불러오지 못했습니다. 새로고침으로 다시 시도해 주세요.</p>}
        {!loaded && !error && <p className="board-status" role="status">작업대를 펼치는 중…</p>}
        {loaded && !visible.length && <p className="board-status">{entries.length ? '일치하는 작업이나 메모가 없습니다.' : '아직 작업대가 비어 있습니다. 새 작업이나 첫 메모를 시작해 보세요.'}</p>}
        <ul className="work-papers" aria-label="개인 작업대">
          {visible.map(item => (
            <li className={`work-paper-place work-paper--${item.source.kind}`} key={item.source.kind + item.source.id}>
              <button type="button" className="note work-paper" aria-haspopup="dialog" onClick={event => open(item.source, event.currentTarget)}>
                <span className="note-top"><span>{item.source.kind === 'tasks' ? '작업' : '아이디어'}</span><span>{item.label}</span>{item.publication && <span className="published-mark"><CheckIcon aria-hidden="true" /> 게시됨</span>}</span>
                <span className="note-title">{item.title}</span>
                {item.excerpt && <span className="note-memo published-excerpt">{item.excerpt}</span>}
                {item.source.kind === 'notes' && <NoteOpinion entry={inbox.get(item.source.id)} linked={related.get(item.source.id)?.[0]} />}
                <span className="note-bottom"><span className="note-mark">{dateLabel(item.date)} {item.source.kind === 'tasks' && '· #' + item.source.id}</span><ArrowUpRightIcon aria-hidden="true" /></span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {selected?.kind === 'scrum' && <Scrum token={token} workshop={workshop} hasError={Boolean(workshopResult.error)} tasks={tasks} notes={notes}
        selectedId={scrumId} select={setScrumId}
        taskTitle={task => taskItem(task).title}
        saveSettings={settings => { workshopResult.update(current => current && { ...current, settings }); refresh() }}
        updateScrum={scrum => workshopResult.update(current => current && { ...current,
          scrums: [scrum, ...current.scrums.filter(entry => entry.id !== scrum.id)].sort((a, b) => b.date.localeCompare(a.date)) })}
        openNote={id => goFromScrum('notes', id)} openTask={id => goFromScrum('tasks', id)}
        startTask={(id, text) => {
          const task = tasks.find(entry => entry.id === id)
          updateTask({ ...task, id, state: 'running', created: task?.created ?? null,
            messages: [...task?.messages ?? [], { task: id, role: 'user', content: text }] })
          goFromScrum('tasks', id)
        }}
        close={close} refresh={refresh} onError={onWorkshopError} />}
      {selected && selected.kind !== 'scrum' && <Detail key={selected.kind + selected.id} selection={selected} task={activeTask} note={activeNote} token={token}
        close={close} select={setSelected} refresh={refresh} updateTask={updateTask} updateNote={updateNote} removeNote={removeNote} onError={onError}
        threadError={{ onError: onWorkshopError, authFailure }} available={canAsk} revision={revision}
        notesUnavailable={noteResult.data !== undefined}
        related={activeNote ? related.get(activeNote.id) ?? [] : []}
        returnToScrum={fromScrum ? () => setSelected({ kind: 'scrum', id: null }) : undefined} />}
    </>
  )
}
