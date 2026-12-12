import { useId } from 'react'
import type { Interview, InterviewEdits, InterviewField } from './interview-api'

const interviewFields = [
  ['audience', '대상 사용자'],
  ['situation', '상황'],
  ['pain', '겪는 불편'],
  ['desiredChange', '제공할 변화'],
  ['successCriteria', '관찰 가능한 확인 기준'],
] as const

const evidenceLabels = { note: '메모', answer: '내 답변', manual: '직접 수정' }

type InterviewDraftProps = {
  fields: Interview['fields']
  edits: InterviewEdits
  confirmed: boolean
  disabled: boolean
  maxLength: number
  onEdit: (field: InterviewField, text: string) => void
}

export function InterviewDraft({ fields, edits, confirmed, disabled, maxLength, onEdit }: InterviewDraftProps) {
  const id = useId()

  function field(key: InterviewField, label: string) {
    const current = fields[key]
    const edited = !confirmed && edits[key] !== undefined
    const locked = current?.locked || edited
    return (
      <div className="interview-field" key={key}>
        <div className="interview-field-heading">
          {confirmed ? <span>{label}</span> : <label htmlFor={id + key}>{label}</label>}
          {locked && <span className="quiet-label">직접 수정{edited ? ' · 저장 전' : ' · 유지'}</span>}
          {!locked && current?.source === 'inference' && <span className="interview-assumption">AI 추정</span>}
        </div>
        {confirmed ? <p className="interview-value">{current?.value}</p> : (
          <textarea id={id + key} rows={2} maxLength={maxLength} disabled={disabled}
            value={edits[key] ?? current?.value ?? ''} placeholder="아직 확인되지 않음"
            onChange={event => onEdit(key, event.target.value)} />
        )}
        {!edited && current && current.evidence.length > 0 && (
          <div className="interview-evidence">
            <span className="quiet-label">사용자 근거</span>
            {current.evidence.map(({ kind, text }, index) => <blockquote key={index}>{evidenceLabels[kind]} · “{text}”</blockquote>)}
          </div>
        )}
      </div>
    )
  }

  return (
    <section className="interview-draft" aria-labelledby={id + 'heading'}>
      <h4 id={id + 'heading'}>{confirmed ? '확정한 제품 약속' : '제품 약속 초안'}</h4>
      {field(...interviewFields[0])}
      <fieldset className="interview-context">
        <legend>상황과 불편</legend>
        {field(...interviewFields[1])}
        {field(...interviewFields[2])}
      </fieldset>
      {field(...interviewFields[3])}
      {field(...interviewFields[4])}
    </section>
  )
}
