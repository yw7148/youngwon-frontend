import { ArrowDownRightIcon, ArrowUpRightIcon, XIcon } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { notes } from './notes'
import { promisePath, promiseTitle } from './promise-model'

type Note = typeof notes[number]

export function Home() {
  const [selected, setSelected] = useState<Note | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  function openNote(note: Note, button: HTMLButtonElement) {
    trigger.current = button
    setSelected(note)
  }

  useLayoutEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal()
  }, [selected])

  function closeNote() {
    dialog.current?.close()
    setSelected(null)
    trigger.current?.focus()
  }

  return (
    <main id="main" tabIndex={-1} className="home">
      <div className="desk-intro">
        <div>
          <p className="desk-kicker"><span aria-hidden="true" /> DEVHUB / YOUNGWON</p>
          <h1>영원의 작업실</h1>
          <p>만들면서 붙여 둔 메모 몇 장.</p>
        </div>
        <p className="desk-hint">메모를 펼치면 작업의 이유와 결과를 볼 수 있어요. <ArrowDownRightIcon aria-hidden="true" /></p>
      </div>
      <section className="home-service" aria-label="AI 서비스">
        <div><span className="eyebrow">NEW / AI SERVICE</span><h2>{promiseTitle}</h2><p>한 줄 아이디어를 AI와 대화하며 사용자에게 약속할 변화와 검증 기준으로 다듬어 보세요.</p></div>
        <a className="primary-link" href={promisePath}>아이디어 발견하기 <ArrowUpRightIcon aria-hidden="true" /></a>
      </section>
      <ul className="desk" aria-label="공개 작업 메모">
        {notes.map(note => (
          <li key={note.id} className={`note-place note-place--${note.id}`}>
            <button
              type="button"
              className="note"
              aria-haspopup="dialog"
              onClick={event => openNote(note, event.currentTarget)}
            >
              <span className="note-top"><span>{note.kind}</span><span>{note.topic}</span></span>
              <span className="note-title">{note.title}</span>
              <span className="note-memo">{note.memo}</span>
              <span className="note-bottom"><span className="note-mark" aria-hidden="true">{note.mark}</span><ArrowUpRightIcon aria-hidden="true" /></span>
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        className="note-dialog"
        aria-labelledby="note-dialog-title"
        onCancel={event => {
          event.preventDefault()
          closeNote()
        }}
        onClick={event => {
          if (event.target === event.currentTarget) closeNote()
        }}
      >
        {selected && (
          <article className={`note-detail note-place--${selected.id}`}>
            <div className="detail-top">
              <p>{selected.kind} / {selected.topic}</p>
              <button type="button" className="detail-close" onClick={closeNote} aria-label="메모 닫기"><XIcon aria-hidden="true" /></button>
            </div>
            <h2 id="note-dialog-title">{selected.title}</h2>
            <p>{selected.reason}</p>
            <p>{selected.result}</p>
            <a className="detail-link" href={selected.url}>{selected.linkLabel} <ArrowUpRightIcon aria-hidden="true" /></a>
          </article>
        )}
      </dialog>
    </main>
  )
}
