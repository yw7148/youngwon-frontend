import { useRef, useState } from 'react'
import { Braces, X } from 'lucide-react'
import { listPublicNotes } from '../generated/public-rest'
import type { PublicNote } from '../generated/public-rest'
import './contract-playground.css'

type Field = {
  name: keyof PublicNote
  type: 'string' | 'string | null'
  required: boolean
  example: string
}

// A teaching projection of one response item. The live contract already includes link.
const consumerFields = [
  { name: 'id', type: 'string', required: true, example: '00000000-0000-4000-8000-000000000001' },
  { name: 'title', type: 'string', required: true, example: '예시 메모' },
  { name: 'memo', type: 'string', required: true, example: '합성 데이터' },
  { name: 'publishedAt', type: 'string', required: true, example: '2026-01-01T00:00:00Z' },
] satisfies Field[]
const optionalLink: Field = { name: 'link', type: 'string | null', required: false, example: 'https://example.test' }

type Change = 'baseline' | 'remove' | 'add'

function typeLine(field: Field) {
  return `  ${field.name}${field.required ? '' : '?'}: ${field.type}`
}

function compare(next: Field[]) {
  const missing = consumerFields.filter(field => field.required && !next.some(candidate => candidate.name === field.name && candidate.required))
  const added = next.filter(field => !consumerFields.some(old => old.name === field.name))
  const lines = [
    ...consumerFields.map(field => ({ field, sign: missing.includes(field) ? '-' : ' ' })),
    ...added.map(field => ({ field, sign: '+' })),
  ]
  const response = [Object.fromEntries(next.map(field => [field.name, field.example]))]
  return { missing, added, lines, response }
}

function ContractExercise() {
  const [change, setChange] = useState<Change>('baseline')
  const next = change === 'remove' ? consumerFields.filter(field => field.name !== 'title')
    : change === 'add' ? [...consumerFields, optionalLink] : consumerFields
  const { missing, added, lines, response } = compare(next)

  return <div className="contract-content">
    <p className="contract-intro">
      <strong>합성 데이터</strong> · <code>{listPublicNotes.method} {listPublicNotes.path}</code>
      <br />공개 메모 응답을 축소한 예시입니다. 실제 응답의 <code>link</code>를 체험에서는 선택 필드로 추가해 보세요.
    </p>
    <div className="contract-controls" role="group" aria-label="응답 계약 변경">
      <button type="button" aria-pressed={change === 'remove'} onClick={() => setChange('remove')}>
        필수 <code>title</code> 제거
      </button>
      <button type="button" aria-pressed={change === 'add'} onClick={() => setChange('add')}>
        선택 <code>link</code> 추가
      </button>
      <button type="button" onClick={() => setChange('baseline')}>초기화</button>
    </div>
    <div role="status" className="contract-result" data-compatible={missing.length === 0}>
      <strong>{missing.length ? '호환성 깨짐' : '호환 가능'}</strong>
      <p>{missing.length > 0
        ? <>응답에 필수 필드 <code>{missing.map(field => field.name).join(', ')}</code>가 없어 기존 소비자의 기대를 충족하지 못합니다.</>
        : added.length > 0
          ? <>기존 필드는 그대로 제공됩니다. 소비자는 모르는 필드 <code>{added.map(field => field.name).join(', ')}</code>를 무시합니다.</>
          : '기존 소비자가 기대하는 필수 필드를 모두 제공합니다.'}</p>
    </div>
    <div className="contract-previews">
      <section aria-labelledby="contract-consumer">
        <h3 id="contract-consumer">기존 소비자의 타입</h3>
        <pre><code>{['type PublicNote = {', ...consumerFields.map(typeLine), '}'].join('\n')}</code></pre>
      </section>
      <section aria-labelledby="contract-diff">
        <h3 id="contract-diff">생성된 타입 차이</h3>
        <pre><code>{'  type PublicNote = {\n'}{lines.map(({ field, sign }) =>
          <span key={field.name} data-sign={sign}>{sign} {typeLine(field)}{'\n'}</span>
        )}{'  }'}</code></pre>
      </section>
      <section aria-labelledby="contract-response">
        <h3 id="contract-response">예시 JSON 응답</h3>
        <pre><code>{JSON.stringify(response, null, 2)}</code></pre>
      </section>
    </div>
    <div className="contract-context">
      <p><strong>바인딩 생성</strong> · 배포 전에 OpenAPI 계약과 SDK 선언에서 프런트엔드가 쓰는 항목을 골라 생성합니다.</p>
      <p><strong>실제 요청</strong> · 브라우저 → Gateway → DevHub API. 여기서는 브라우저 안에서 예시만 계산합니다.</p>
    </div>
  </div>
}

export function ContractPlayground({ onOpen }: { onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  return <>
    <button className="contract-trigger" ref={trigger} type="button" aria-haspopup="dialog" onClick={() => {
      onOpen()
      setOpen(true)
      dialog.current?.showModal()
    }}><Braces size={16} aria-hidden="true" />API 계약 체험</button>
    <dialog className="contract-dialog" ref={dialog} aria-labelledby="contract-title" onClose={() => {
      setOpen(false)
      trigger.current?.focus()
    }}>
      <header className="contract-heading">
        <h2 id="contract-title">DevHub API 계약 체험</h2>
        <button aria-label="API 계약 체험 닫기" type="button" onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      {open && <ContractExercise />}
    </dialog>
  </>
}
