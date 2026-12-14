import { useRef, useState } from 'react'
import { Download, Rocket, X } from 'lucide-react'
import { scopeOptions } from './catalog'
import type { ScopeId } from './catalog'
import { backends, buildGuide, clouds, connectionFor, customLimit, runtimes, validBackendLabel } from './guide'
import type { GuideSettings } from './guide'
import './starter.css'

type CopyField = 'address' | 'connection' | 'prompt' | 'markdown'
type CopyResult = { field: CopyField; ok: boolean }

function GuideForm({ initialScope }: { initialScope: ScopeId }) {
  const [settings, setSettings] = useState<GuideSettings>({
    scopeId: initialScope, cloud: 'local', runtime: 'compose', backend: 'node', customBackend: '',
  })
  const [output, setOutput] = useState<'prompt' | 'markdown'>('prompt')
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null)
  const addressRef = useRef<HTMLTextAreaElement>(null)
  const connectionRef = useRef<HTMLTextAreaElement>(null)
  const previewRef = useRef<HTMLTextAreaElement>(null)
  const connection = connectionFor(location)
  const guide = buildGuide(settings, connection.url)
  const invalidLabel = settings.backend === 'custom' && !validBackendLabel(settings.customBackend)
  const area = guide?.[output] ?? ''

  function update<K extends keyof GuideSettings>(key: K, value: GuideSettings[K]) {
    setSettings(current => ({ ...current, [key]: value }))
    setCopyResult(null)
  }

  async function copy(field: CopyField, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopyResult({ field, ok: true })
    } catch {
      const element = field === 'address' ? addressRef.current : field === 'connection' ? connectionRef.current : previewRef.current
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
    <p className="starter-intro">공개 지도에서 시작할 범위를 정하고, 내 환경에 맞는 설계 안내를 가져가세요. 설정은 이 화면에서만 사용합니다.</p>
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
    <section className="starter-output" aria-labelledby="starter-output-title">
      <h3 id="starter-output-title">미리보기</h3>
      <div className="starter-output-actions">
        <div className="starter-mode" role="group" aria-label="미리보기 형식">
          <button type="button" aria-pressed={output === 'prompt'} onClick={() => { setOutput('prompt'); setCopyResult(null) }}>프롬프트</button>
          <button type="button" aria-pressed={output === 'markdown'} onClick={() => { setOutput('markdown'); setCopyResult(null) }}>Markdown</button>
        </div>
        <div className="starter-download">
          <button type="button" disabled={!guide} onClick={() => copy(output, area)}>
            {output === 'prompt' ? '프롬프트 복사' : 'Markdown 복사'}
          </button>
          <button type="button" disabled={!guide} onClick={download} aria-label="Markdown 다운로드">
            <Download size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <textarea aria-label={output === 'prompt' ? '프롬프트 미리보기' : 'Markdown 미리보기'}
        ref={previewRef} value={area} readOnly spellCheck={false} rows={7}
        placeholder={invalidLabel ? '백엔드 이름을 입력하면 미리보기를 만들 수 있습니다.' : undefined} />
      <p role="status" className="starter-status">{copiedConnection ? '' : copyMessage}</p>
    </section>
    <section className="starter-connect" aria-labelledby="starter-connect-title">
      <h3 id="starter-connect-title">공개 MCP 연결</h3>
      <p>{connection.environment} 주소 · 로그인 없이 Streamable HTTP를 지원하는 클라이언트에 등록하세요.</p>
      <div className="starter-copy-row">
        <textarea aria-label="MCP 주소" ref={addressRef} value={connection.url} rows={2} readOnly spellCheck={false} />
        <button type="button" onClick={() => copy('address', connection.url)}>주소 복사</button>
      </div>
      <div className="starter-copy-row">
        <textarea aria-label="Claude Code 연결 예" ref={connectionRef} value={connection.command} rows={2} readOnly spellCheck={false} />
        <button type="button" onClick={() => copy('connection', connection.command)}>연결 예 복사</button>
      </div>
      <p>Claude Code 예시를 터미널에서 실행하고 AI 대화에 프롬프트를 붙여 넣으세요. MCP를 사용할 수 없다면 Markdown 전체를 붙여 넣으세요.</p>
      <p role="status" className="starter-status">{copiedConnection ? copyMessage : ''}</p>
    </section>
  </>
}

export function Starter({ selectedScope }: { selectedScope: ScopeId }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [initialScope, setInitialScope] = useState<ScopeId | null>(null)

  return <>
    <button ref={trigger} type="button" className="starter-trigger" onClick={() => {
      setInitialScope(selectedScope)
      dialog.current?.showModal()
    }}><Rocket size={16} aria-hidden="true" />이 구조로 시작하기</button>
    <dialog ref={dialog} className="starter-dialog" aria-labelledby="starter-title" onClose={() => {
      setInitialScope(null)
      trigger.current?.focus()
    }}>
      <div className="starter-heading">
        <h2 id="starter-title">이 구조로 시작하기</h2>
        <button type="button" aria-label="시작하기 닫기" onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {initialScope && <GuideForm initialScope={initialScope} />}
    </dialog>
  </>
}
