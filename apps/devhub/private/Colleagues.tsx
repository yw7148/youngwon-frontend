import { ArrowUpRightIcon, CircleAlertIcon, ListChecksIcon, ScanEyeIcon, SparklesIcon, UsersIcon } from 'lucide-react'
import { useRef } from 'react'
import type { MouseEventHandler, ReactNode } from 'react'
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

export function WorkshopMenu({ workshop, hasError, openScrum }: {
  workshop?: Workshop; hasError: boolean; openScrum: MouseEventHandler<HTMLButtonElement>
}) {
  return (
    <details className="workshop-menu">
      <summary><UsersIcon aria-hidden="true" /> 스크럼과 참여자</summary>
      <div className="workshop-menu-panel">
        <ul className="colleague-roster" aria-label="동료 역할">
          {roles.map(role => <li key={role} className="colleague-seat"><Avatar role={role} />
            <span><strong>{colleagues[role].name}</strong><br />{colleagues[role].purpose}</span></li>)}
        </ul>
        <p className="helper">{hasError ? '스크럼 일정을 불러오지 못했습니다.'
          : !workshop ? '스크럼 일정 확인 중'
          : workshop.settings.enabled ? `매일 ${workshop.settings.time} · 한국 시간` : '자동 스크럼 꺼짐'}</p>
        <button type="button" className="secondary" aria-haspopup="dialog" onClick={openScrum}>
          스크럼 열기 <ArrowUpRightIcon aria-hidden="true" />
        </button>
      </div>
    </details>
  )
}

export function NoteSignal({ entry }: { entry?: WorkshopInboxItem }) {
  if (!entry || !entry.unread) return null
  const authors = entry.unreadAuthors ?? []
  const label = authors.length ? '미확인 동료 의견 · ' + authors.map(role => colleagues[role].name).join(', ') : '미확인 동료 의견'
  return <span className="note-signal">
    <span className="visually-hidden">{label}</span>
    <span className="note-signal-dot" aria-hidden="true" />
    {authors.map(role => <Avatar key={role} role={role} />)}
  </span>
}

const time = new Intl.DateTimeFormat('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' })

export function Opinion({ message, children }: { message: WorkshopMessage; children?: ReactNode }) {
  const role = message.author
  return (
    <li className="colleague-opinion" data-opinion-id={role === 'owner' ? undefined : message.id} tabIndex={role === 'owner' ? undefined : -1}>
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
