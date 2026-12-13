import { ArrowUpIcon, ChevronDownIcon, LightbulbIcon, LockKeyholeIcon, MessagesSquareIcon, PlayIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import type { ColleagueRole, NoteMode } from './workshop-contract'
import { Avatar, colleagues, roles } from './Colleagues'

export type ComposerChoice = { mode: NoteMode | 'start'; roles: ColleagueRole[]; classifyRecord: boolean }

const preferenceKey = 'devhub.worktable-composer'
const choices = {
  record: { name: '그냥 기록', detail: '나만 기록', action: '메모 저장', icon: LockKeyholeIcon },
  discuss: { name: '함께 논의', detail: '동료에게 의견 요청', action: '논의 요청', icon: MessagesSquareIcon },
  develop: { name: '아이디어 발전', detail: '동료와 대안 탐색', action: '아이디어 발전 요청', icon: LightbulbIcon },
  start: { name: '작업 시작', detail: 'Hermes 실행', action: 'Hermes 작업 시작', icon: PlayIcon },
}
const modes = Object.keys(choices) as ComposerChoice['mode'][]

function readChoice(): ComposerChoice {
  const defaults: ComposerChoice = { mode: 'record', roles: [], classifyRecord: false }
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey) ?? 'null')
    if (saved && modes.includes(saved.mode)) {
      return {
        mode: saved.mode,
        roles: Array.isArray(saved.roles) ? roles.filter(role => saved.roles.includes(role)) : [],
        classifyRecord: saved.classifyRecord === true,
      }
    }
    // Carry forward the previously saved choice to request colleague opinions.
    if (localStorage.getItem('devhub.colleague-opinions') === 'on') return { ...defaults, mode: 'discuss' }
  } catch { /* The worktable still works with browser storage disabled. */ }
  return defaults
}

export function Composer({ canAsk, submit }: {
  canAsk: boolean
  submit: (text: string, choice: ComposerChoice) => Promise<string>
}) {
  const [choice, setChoice] = useState(readChoice)
  const [draft, setDraft] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState('')
  const [sent, setSent] = useState(false)
  const request = useRef(false)
  const composing = useRef(false)
  const menu = useRef<HTMLDivElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const { mode } = choice
  const selected = choices[mode]
  const Icon = selected.icon
  const collaborative = mode === 'discuss' || mode === 'develop'
  const description = collaborative ? (choice.roles.length ? choice.roles.map(role => colleagues[role].name).join(' · ') : '동료 자동 선택')
    : mode === 'record' && choice.classifyRecord ? '나만 기록 · AI 분류' : selected.detail

  useEffect(() => {
    if (!settingsOpen) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setSettingsOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [settingsOpen])

  function configure(next: ComposerChoice) {
    setChoice(next)
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)) }
    catch { /* The current choice remains available until logout. */ }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = draft.trim()
    if (composing.current || request.current || !text || (collaborative && !canAsk)) return
    request.current = true
    setSending(true)
    setStatus('')
    setSettingsOpen(false)
    try {
      // A failed request returns its status and leaves the draft in memory.
      const message = await submit(text, choice)
      setSent(true)
      setDraft('')
      setStatus(message)
    } catch (error) {
      setSent(false)
      setStatus(error instanceof Error ? error.message : '전송하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      request.current = false
      setSending(false)
    }
  }

  function keyboard(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || composing.current || event.nativeEvent.isComposing || event.keyCode === 229 ||
        event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
    // Task mode requires activating the visibly labeled submit button.
    if (mode === 'start') return
    event.preventDefault()
    if (!event.repeat) event.currentTarget.form?.requestSubmit()
  }

  return (
    <form className="work-composer" onSubmit={send}>
      <label className="visually-hidden" htmlFor="work-message">작업대 입력</label>
      <div className="composer-surface">
        <textarea id="work-message" ref={field} rows={2} value={draft} maxLength={10000}
          placeholder="기록하거나, 동료에게 묻거나, 할 일을 적어 보세요."
          aria-describedby="composer-choice-summary" readOnly={sending}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
          onKeyDown={keyboard} onChange={event => { setDraft(event.target.value); if (sent) setStatus('') }} />
        <div className="composer-controls">
          <div className="composer-menu" ref={menu} onKeyDown={event => {
            if (event.key === 'Escape' && settingsOpen) { setSettingsOpen(false); menuButton.current?.focus() }
          }}>
            <button className="secondary composer-choice" ref={menuButton} type="button" disabled={sending}
              aria-expanded={settingsOpen} aria-controls="composer-settings" onClick={() => setSettingsOpen(open => !open)}>
              <Icon aria-hidden="true" />{selected.name}<ChevronDownIcon aria-hidden="true" />
            </button>
            <div id="composer-settings" className="composer-settings" hidden={!settingsOpen}>
              <fieldset>
                <legend>입력 방식</legend>
                {modes.map(value => {
                  const ModeIcon = choices[value].icon
                  return <label key={value}><input type="radio" name="composer-mode" value={value} checked={mode === value}
                    onChange={() => configure({ ...choice, mode: value })} />
                  <ModeIcon aria-hidden="true" />{choices[value].name}</label>
                })}
              </fieldset>
              {collaborative && <fieldset>
                <legend>대화에 참여할 동료</legend>
                <p className="helper">선택하지 않으면 필요한 동료가 참여합니다.</p>
                {roles.map(role => <label key={role}><input type="checkbox" checked={choice.roles.includes(role)} onChange={event => {
                  const selectedRoles = event.target.checked ? [...choice.roles, role] : choice.roles.filter(value => value !== role)
                  configure({ ...choice, roles: selectedRoles })
                }} /><Avatar role={role} />{colleagues[role].name}</label>)}
              </fieldset>}
              {mode === 'record' && <label><input type="checkbox" checked={choice.classifyRecord}
                onChange={event => configure({ ...choice, classifyRecord: event.target.checked })} />AI 분류 사용</label>}
              <button className="secondary" type="button" onClick={() => { setSettingsOpen(false); field.current?.focus() }}>입력으로 돌아가기</button>
            </div>
          </div>
          <span className="composer-summary" id="composer-choice-summary">{description}</span>
          <button className="composer-send" type="submit" disabled={sending || !draft.trim() || (collaborative && !canAsk)}>
            <span>{sending ? '전송 중' : selected.action}</span><ArrowUpIcon aria-hidden="true" />
          </button>
        </div>
      </div>
      {collaborative && !canAsk && <p className="helper">현재 동료에게 의견을 요청할 수 없습니다.</p>}
      <p className="composer-status" role="status">{status}</p>
    </form>
  )
}
