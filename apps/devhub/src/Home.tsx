import { ArrowDownRightIcon, ArrowUpRightIcon, XIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Laboratory } from './Laboratory'
import { notes } from './notes'
import type { PublicNote } from './api-contract'
import { getPublicNotes } from './public-api'
import { PublishedPaper } from './PublishedPaper'

type Note = typeof notes[number] | PublicNote

export function Home() {
  const [published, setPublished] = useState<PublicNote[]>([])
  const [loadError, setLoadError] = useState(false)
  useEffect(() => {
    let pending: AbortController | undefined
    function refresh() {
      pending?.abort()
      const controller = new AbortController()
      pending = controller
      getPublicNotes(controller.signal).then(notes => {
        if (!controller.signal.aborted) { setPublished(notes); setLoadError(false) }
      }).catch(() => {
        if (!controller.signal.aborted) { setPublished([]); setLoadError(true) }
      })
    }
    refresh()
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) refresh() }
    window.addEventListener('pageshow', onShow)
    window.addEventListener('focus', refresh)
    return () => {
      pending?.abort()
      window.removeEventListener('pageshow', onShow)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const [selection, setSelected] = useState<Note | null>(null)
  const selected = selection && 'kind' in selection ? selection : published.find(note => note.id === selection?.id) ?? null
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  function openNote(note: Note, button: HTMLButtonElement) {
    trigger.current = button
    setSelected(note)
  }

  useLayoutEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal()
    else if (!selected && dialog.current?.open) { dialog.current.close(); trigger.current?.focus() }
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
        {published.map(note => (
          <li key={'published-' + note.id} className="note-place note-place--published">
            <button type="button" className="note" aria-haspopup="dialog" onClick={event => openNote(note, event.currentTarget)}>
              <span className="note-top">공개 작업 메모</span>
              <span className="note-title">{note.title}</span>
              <span className="note-memo published-excerpt">{note.memo}</span>
              <span className="note-bottom"><span className="note-mark">{new Date(note.publishedAt).toLocaleDateString('ko-KR')}</span><ArrowUpRightIcon aria-hidden="true" /></span>
            </button>
          </li>
        ))}
      </ul>
      {loadError && <p className="public-load-status" role="status">새로 게시한 메모를 불러오지 못했습니다. 잠시 후 다시 방문해 주세요.</p>}
      <Laboratory />
      <dialog
        ref={dialog}
        className="note-dialog"
        aria-label={selected?.title ?? "공개 작업 메모"}
        onCancel={event => {
          event.preventDefault()
          closeNote()
        }}
        onClick={event => {
          if (event.target === event.currentTarget) closeNote()
        }}
      >
        {selected && (
          <article className={`note-detail note-place--${'kind' in selected ? selected.id : 'published'}`}>
            <div className="detail-top">
              <p>{'kind' in selected ? selected.kind + ' / ' + selected.topic : '공개 작업 메모'}</p>
              <button type="button" className="detail-close" onClick={closeNote} aria-label="메모 닫기"><XIcon aria-hidden="true" /></button>
            </div>
            {'kind' in selected ? <>
            <h2>{selected.title}</h2>
            <p>{selected.reason}</p>
            <p>{selected.result}</p>
            <a className="detail-link" href={selected.url}>{selected.linkLabel} <ArrowUpRightIcon aria-hidden="true" /></a>
            </> : <PublishedPaper fields={selected} />}
          </article>
        )}
      </dialog>
    </main>
  )
}
