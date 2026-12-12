import { ArrowUpRightIcon, CalendarDaysIcon, CircleAlertIcon, Clock3Icon, ListChecksIcon, ScanEyeIcon, SparklesIcon } from 'lucide-react'
import { useRef } from 'react'
import type { MouseEventHandler, ReactNode, Ref } from 'react'
import type { TaskId } from '../src/api-contract'
import type { ColleagueRole, Workshop, WorkshopInboxItem, WorkshopMessage, WorkshopStatus } from './workshop-contract'

export const colleagues = {
  secretary: { name: '비서', purpose: '우선순위와 결정 질문', icon: ListChecksIcon },
  inventor: { name: '발명가', purpose: '대안과 작은 실험', icon: SparklesIcon },
  critic: { name: '비평가', purpose: '반론과 확인 방법', icon: ScanEyeIcon },
}
export const roles = Object.keys(colleagues) as ColleagueRole[]

export function Avatar({ role }: { role: ColleagueRole }) {
  const Icon = colleagues[role].icon
  return <span className={`colleague-avatar colleague-avatar--${role}`} aria-hidden="true"><Icon /></span>
}

const states = { queued: '대기 중', running: '작성 중', ready: '준비 완료', failed: '준비 실패', idle: '의견 없음' }
export const preparing = (state?: WorkshopStatus | 'idle') => state === 'queued' || state === 'running'

export function State({ value }: { value: WorkshopStatus | 'idle' }) {
  return <span className={`colleague-state colleague-state--${value}`}>{value === 'failed'
    ? <CircleAlertIcon aria-hidden="true" />
    : <span aria-hidden="true" />}{states[value]}</span>
}

export function useRequestKey() {
  const key = useRef<{ input: string; id: string } | undefined>(undefined)
  return {
    for(input: string) {
      if (key.current?.input !== input) key.current = { input, id: crypto.randomUUID() }
      return key.current.id
    },
    clear() { key.current = undefined },
  }
}

export function ColleagueDesk({ workshop, hasError, noteTitle, openScrum, openOpinion }: {
  workshop?: Workshop; hasError: boolean; openScrum: MouseEventHandler<HTMLButtonElement>
  noteTitle: (note: TaskId) => string | undefined
  openOpinion: (note: TaskId, messageId: string, button: HTMLButtonElement) => void
}) {
  const latest = workshop?.scrums[0]
  const pending = latest?.items.filter(item => !item.decision || item.decision.action === 'defer').length
  const opinions = new Map<ColleagueRole, { note: TaskId; title: string; message: WorkshopMessage; unread: boolean }>()
  let unread = 0
  for (const item of workshop?.inbox ?? []) {
    unread += item.unread
    const message = item.message
    const title = noteTitle(item.noteId)
    if (!message || message.author === 'owner' || !title) continue
    const current = opinions.get(message.author)
    const isUnread = item.unread > 0
    if (!current || (isUnread && !current.unread) ||
        (isUnread === current.unread && message.createdAt > current.message.createdAt)) {
      opinions.set(message.author, { note: item.noteId, title, message, unread: isUnread })
    }
  }
  const recent = [...opinions].sort(([, a], [, b]) => Number(b.unread) - Number(a.unread) ||
    b.message.createdAt.localeCompare(a.message.createdAt))

  return (
    <section className="colleague-desk" aria-labelledby="colleague-desk-heading">
      <div>
        <div className="colleague-desk-heading">
          <h2 id="colleague-desk-heading">함께 일하는 동료</h2>
          {unread > 0 && <span className="colleague-unread">새 의견 {unread}</span>}
        </div>
        <ul className="colleague-roster" aria-label="동료 역할">
          {roles.map(role => {
            const { name, purpose } = colleagues[role]
            const activity = workshop?.activity[role]
            const state = workshop?.available && !hasError && (activity?.running ? '의견 작성 중' : activity?.queued ? '의견 대기 중' : null)
            return (
              <li key={role} className="colleague-seat">
                <Avatar role={role} />
                <span className="colleague-seat-name" title={purpose}>{name}</span>
                {state && <span className="colleague-seat-state" data-active={Boolean(activity?.running)}>{state}</span>}
              </li>
            )
          })}
        </ul>
        {hasError ? <p className="colleague-desk-notice" role="status">동료 상태를 불러오지 못했습니다. 새로고침으로 다시 확인할 수 있어요.</p>
          : !workshop ? <p className="colleague-desk-notice" role="status">동료 상태를 확인하는 중…</p>
          : !workshop.available && <p className="colleague-desk-notice" role="status">현재 새 AI 의견을 받을 수 없습니다.</p>}
        {recent.length > 0 && <ul className="colleague-recent" aria-label="메모에 남긴 최근 의견">
          {recent.map(([role, opinion]) => <li key={role}>
            <button type="button" className="colleague-shortcut" aria-haspopup="dialog"
              onClick={event => openOpinion(opinion.note, opinion.message.id, event.currentTarget)}>
              <Avatar role={role} />
              <span className="colleague-shortcut-content">
                <span className="colleague-shortcut-byline"><strong>{colleagues[role].name}</strong>
                  {opinion.unread && <span className="colleague-unread">새 의견</span>}
                  <span className="colleague-shortcut-note">{opinion.title}</span>
                </span>
                <span className="colleague-shortcut-text">{opinion.message.text}</span>
              </span>
              <ArrowUpRightIcon aria-hidden="true" />
            </button>
          </li>)}
        </ul>}
      </div>
      <div className="scrum-card">
        <div className="scrum-card-title"><CalendarDaysIcon aria-hidden="true" /><h3>비공개 스크럼</h3></div>
        <p className="scrum-schedule"><Clock3Icon aria-hidden="true" />{hasError ? '일정 확인 실패' : workshop
          ? workshop.settings.enabled ? `매일 ${workshop.settings.time} · 한국 시간` : '자동 준비 꺼짐'
          : '일정 확인 중'}</p>
        <p className="scrum-card-status">{latest
          ? <><State value={latest.status} />{!preparing(latest.status) && <span>{pending ? `살펴볼 안건 ${pending}개` : '안건 검토 완료'}</span>}</>
          : workshop && '준비된 스크럼 없음'}</p>
        <button type="button" className="secondary" aria-haspopup="dialog" onClick={openScrum}>스크럼 열기 <ArrowUpRightIcon aria-hidden="true" /></button>
      </div>
    </section>
  )
}

export function NoteOpinion({ entry, linked }: { entry?: WorkshopInboxItem; linked?: { title: string; state?: string } }) {
  const message = entry?.message
  const author = message && message.author !== 'owner' ? message.author : null
  if (!entry && !linked) return null
  return (
    <span className="note-opinion">
      {author && message && <span className="note-opinion-byline"><Avatar role={author} /><strong>{colleagues[author].name}</strong>
        {entry && entry.unread > 0 && <span className="colleague-unread">새 의견 {entry.unread}</span>}
      </span>}
      {message && <span className="note-opinion-text">{message.text}</span>}
      <span className="note-opinion-meta">
        {entry && (entry.status !== 'ready' || !message) && <State value={entry.status === 'ready' ? 'idle' : entry.status} />}
        {linked && <span className="note-opinion-task">연결된 작업 · {linked.title}{linked.state ? ' · ' + linked.state : ''}</span>}
      </span>
    </span>
  )
}

const time = new Intl.DateTimeFormat('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' })

export function Opinion({ message, focusRef, children }: { message: WorkshopMessage; focusRef?: Ref<HTMLLIElement>; children?: ReactNode }) {
  const role = message.author
  return (
    <li className="colleague-opinion" ref={focusRef} tabIndex={focusRef ? -1 : undefined}>
      <div className="opinion-byline">
        {role === 'owner' ? <span className="opinion-owner" aria-hidden="true">영</span> : <Avatar role={role} />}
        <span><strong>{role === 'owner' ? '나' : colleagues[role].name}</strong>
          {role !== 'owner' && <span className="opinion-purpose">{colleagues[role].purpose}</span>}</span>
        <time dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time>
      </div>
      <p>{message.text}</p>
      {children}
    </li>
  )
}
