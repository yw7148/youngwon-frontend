import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Download, X } from 'lucide-react'
import { scopeOptions } from './catalog.js'
import type { ScopeId } from './catalog.js'
import { backends, buildGuide, clouds, connectionFor, customLimit, runtimes, validBackendLabel } from './guide'
import type { GuideSettings } from './guide'
import './starter.css'

type CopyField = 'address' | 'connection' | 'prompt' | 'markdown'
type CopyResult = { field: CopyField; ok: boolean }

function GuideForm({ initialScope }: { initialScope: ScopeId }) {
  const [settings, setSettings] = useState<GuideSettings>({
    scopeId: initialScope, cloud: 'local', runtime: 'compose', backend: 'node', customBackend: '',
  })
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null)
  const addressRef = useRef<HTMLTextAreaElement>(null)
  const connectionRef = useRef<HTMLTextAreaElement>(null)
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const markdownRef = useRef<HTMLTextAreaElement>(null)
  const connection = connectionFor(location)
  const guide = buildGuide(settings, connection.url)
  const invalidLabel = settings.backend === 'custom' && !validBackendLabel(settings.customBackend)

  function update<K extends keyof GuideSettings>(key: K, value: GuideSettings[K]) {
    setSettings(current => ({ ...current, [key]: value }))
    setCopyResult(null)
  }

  async function copy(field: CopyField, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopyResult({ field, ok: true })
    } catch {
      const element = field === 'address' ? addressRef.current : field === 'connection' ? connectionRef.current
        : field === 'prompt' ? promptRef.current : markdownRef.current
      element?.focus()
      element?.select()
      setCopyResult({ field, ok: false })
    }
  }

  function download() {
    if (!guide) return
    const url = URL.createObjectURL(new Blob([guide.markdown], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'server-map-' + settings.scopeId.replace(':', '-') + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const entries = Object.entries
  const copyMessage = copyResult
    ? copyResult.ok ? ({
      address: 'MCP 주소', connection: '연결 예', prompt: '프롬프트', markdown: 'Markdown',
    }[copyResult.field]) + ' 복사 완료'
      : '자동 복사를 사용할 수 없습니다. 선택된 내용을 직접 복사하세요.'
    : ''
  const copiedConnection = copyResult?.field === 'address' || copyResult?.field === 'connection'
  return <>
    <section className="starter-environment" aria-labelledby="starter-environment-title">
      <h3 id="starter-environment-title">범위와 실행 환경</h3>
      <div className="starter-settings">
        <div>
          <label htmlFor="starter-scope">범위</label>
          <select id="starter-scope" value={settings.scopeId} onChange={event => update('scopeId', event.target.value as ScopeId)}>
            <option value="operations">운영 전체</option>
            <optgroup label="서비스와 과거 프로젝트">
              {scopeOptions.filter(option => option.id.startsWith('service:')).map(option =>
                <option key={option.id} value={option.id}>{option.name}</option>)}
            </optgroup>
            <optgroup label="개별 요청">
              {scopeOptions.flatMap(option => option.group ? [
                <option key={option.id} value={option.id}>{option.group} · {option.name}</option>,
              ] : [])}
            </optgroup>
          </select>
        </div>
        <div>
          <label htmlFor="starter-cloud">클라우드·호스트</label>
          <select id="starter-cloud" value={settings.cloud} onChange={event => update('cloud', event.target.value as GuideSettings['cloud'])}>
            {entries(clouds).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="starter-runtime">실행 방식</label>
          <select id="starter-runtime" value={settings.runtime} onChange={event => update('runtime', event.target.value as GuideSettings['runtime'])}>
            {entries(runtimes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="starter-backend">백엔드</label>
          <select id="starter-backend" value={settings.backend} onChange={event => update('backend', event.target.value as GuideSettings['backend'])}>
            {entries(backends).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
        {settings.backend === 'custom' && <div className="starter-custom">
          <label htmlFor="starter-custom">백엔드 이름</label>
          <input id="starter-custom" value={settings.customBackend} maxLength={customLimit} autoComplete="off" spellCheck={false}
            aria-invalid={invalidLabel} aria-describedby="starter-name-hint"
            onChange={event => update('customBackend', event.target.value)} />
          <small id="starter-name-hint">이름 1–40자. 글자, 숫자, 공백, 점, +, #, -를 쓸 수 있습니다.</small>
        </div>}
      </div>
    </section>
    <section className="starter-output" aria-labelledby="starter-output-title">
      <div className="starter-output-heading">
        <h3 id="starter-output-title">프롬프트</h3>
        <button type="button" className="starter-primary" disabled={!guide} onClick={() => copy('prompt', guide?.prompt ?? '')}>프롬프트 복사</button>
      </div>
      <textarea aria-label="프롬프트 미리보기" ref={promptRef} value={guide?.prompt ?? ''} readOnly spellCheck={false} rows={3}
        placeholder={invalidLabel ? '백엔드 이름을 입력하면 미리보기를 만들 수 있습니다.' : undefined} />
      <p role="status" className="starter-status">{copyResult?.field === 'prompt' ? copyMessage : ''}</p>
    </section>
    <div className="starter-delivery">
      <details className="starter-connect">
        <summary>공개 MCP 연결</summary>
        <p>{connection.environment} 주소 · {connection.access}</p>
        <div className="starter-copy-row">
          <textarea aria-label="MCP 주소" ref={addressRef} value={connection.url} rows={2} readOnly spellCheck={false} />
          <button type="button" onClick={() => copy('address', connection.url)}>주소 복사</button>
        </div>
        <div className="starter-copy-row">
          <textarea aria-label="Claude Code 연결 예" ref={connectionRef} value={connection.command} rows={2} readOnly spellCheck={false} />
          <button type="button" onClick={() => copy('connection', connection.command)}>연결 예 복사</button>
        </div>
        <p>연결 예를 실행한 뒤 복사한 프롬프트를 붙여 넣으세요.</p>
        <p role="status" className="starter-status">{copiedConnection ? copyMessage : ''}</p>
      </details>
      <details className="starter-markdown">
        <summary>Markdown 가져가기</summary>
        <p>MCP 연결 없이 이 문서를 AI 대화에 붙여 넣을 수 있어요.</p>
        <div className="starter-output-heading">
          <button type="button" disabled={!guide} onClick={() => copy('markdown', guide?.markdown ?? '')}>Markdown 복사</button>
          <button type="button" disabled={!guide} onClick={download} aria-label="Markdown 다운로드">
            <Download size={16} aria-hidden="true" /> 다운로드
          </button>
        </div>
        <textarea aria-label="Markdown 미리보기" ref={markdownRef} value={guide?.markdown ?? ''} readOnly spellCheck={false} rows={5} />
        <p role="status" className="starter-status">{copyResult?.field === 'markdown' ? copyMessage : ''}</p>
      </details>
    </div>
  </>
}

export function Starter({ selectedScope, onOpen }: { selectedScope: ScopeId; onOpen?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [initialScope, setInitialScope] = useState<ScopeId | null>(null)
  const [tooltipOpen, setTooltipOpen] = useState(false)

  useEffect(() => {
    if (!tooltipOpen) return
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setTooltipOpen(false)
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [tooltipOpen])

  return <>
    <div className="starter-anchor" onPointerEnter={event => {
      if (event.pointerType !== 'touch') setTooltipOpen(true)
    }} onPointerLeave={() => {
      if (!trigger.current?.matches(':focus-visible')) setTooltipOpen(false)
    }}>
      <button ref={trigger} type="button" className="starter-trigger" aria-haspopup="dialog" aria-describedby="starter-tooltip"
        onFocus={event => setTooltipOpen(event.currentTarget.matches(':focus-visible'))} onBlur={() => setTooltipOpen(false)}
        onClick={() => {
          setTooltipOpen(false)
          setInitialScope(selectedScope)
          onOpen?.()
          dialog.current?.showModal()
        }}>
        Recast <ArrowUpRight size={16} aria-hidden="true" />
      </button>
      <span id="starter-tooltip" className="starter-tooltip" role="tooltip" hidden={!tooltipOpen}>이 설계를 내 환경에 맞게 가져가기</span>
    </div>
    <dialog ref={dialog} className="starter-dialog" aria-labelledby="starter-title" aria-describedby="starter-intro" onClose={() => {
      setInitialScope(null)
      trigger.current?.focus()
      setTooltipOpen(false)
    }}>
      <div className="starter-heading">
        <h2 id="starter-title">Recast</h2>
        <button type="button" aria-label="Recast 닫기" onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div id="starter-intro" className="starter-intro">
        <p>영원의 설계를, 당신의 환경으로.</p>
        <p>환경을 고르고 프롬프트를 복사하세요.</p>
      </div>
      {initialScope && <GuideForm initialScope={initialScope} />}
    </dialog>
  </>
}
