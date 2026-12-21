import { ArrowUpRightIcon, Play, XIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Laboratory } from './Laboratory'
import type { PublicNote } from './api-contract'
import { getPublicNotes } from './public-api'
import { PublishedPaper } from './PublishedPaper'

const picnomId = '9c69c2dc-2594-45fe-b9a1-d797f74a0937'
const picnomPlay = 'https://portfolio-api.youngwon.me/picnom-play/'

export function Home() {
  const [published, setPublished] = useState<PublicNote[]>([])
  const [loadError, setLoadError] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = published.find(note => note.id === selectedId)
  const main = useRef<HTMLElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let pending: AbortController | undefined
    function refresh() {
      pending?.abort()
      const controller = new AbortController()
      pending = controller
      getPublicNotes(controller.signal).then(notes => {
        if (controller.signal.aborted) return
        setPublished(notes)
        setLoadError(false)
        setSelectedId(id => notes.some(note => note.id === id) ? id : null)
      }).catch(() => {
        if (controller.signal.aborted) return
        setPublished([])
        setLoadError(true)
        setSelectedId(null)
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

  useLayoutEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal()
    else if (!selected && dialog.current?.open) {
      dialog.current.close()
      const returnFocus = trigger.current?.isConnected ? trigger.current : main.current
      returnFocus?.focus()
    }
  }, [selected])

  function openNote(button: HTMLButtonElement, note: PublicNote) {
    trigger.current = button
    setSelectedId(note.id)
  }

  function closeNote() {
    setSelectedId(null)
  }

  return (
    <main id="main" ref={main} tabIndex={-1} className="home">
      <div className="desk-intro">
        <h1>영원의 작업실</h1>
        <p>만들고 있는 것과 문득 떠오른 생각을 붙여 두는 곳.</p>
      </div>
      {published.length > 0 && (
        <ul className="desk" role="list" aria-label="공개 포스트잇">
          {published.map(note => (
            <li key={note.id} className="note-place">
              {note.id === picnomId ? (
                <div className="note">
                  <span className="note-title">{note.title}</span>
                  <span className="note-memo">{note.memo}</span>
                  <span className="note-bottom">
                    <button type="button" className="note-intro" aria-label={note.title + ' 소개 보기'}
                      aria-haspopup="dialog" onClick={event => openNote(event.currentTarget, note)}>소개 보기</button>
                    <a className="note-play" href={picnomPlay} aria-label={note.title + ' 바로 플레이'} referrerPolicy="no-referrer">
                      <Play aria-hidden="true" fill="currentColor" /> 바로 플레이
                    </a>
                  </span>
                </div>
              ) : (
                <button type="button" className="note" aria-haspopup="dialog" onClick={event => openNote(event.currentTarget, note)}>
                  <span className="note-title">{note.title}</span>
                  <span className="note-memo">{note.memo}</span>
                  <span className="note-bottom">
                    <time dateTime={note.publishedAt}>{new Date(note.publishedAt).toLocaleDateString('ko-KR')}</time>
                    <ArrowUpRightIcon aria-hidden="true" />
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {loadError && <p className="public-load-status" role="status">공개 포스트잇을 불러오지 못했어요.</p>}
      <Laboratory />
      <dialog
        ref={dialog}
        className="note-dialog"
        aria-label={selected?.title ?? '공개 포스트잇'}
        onCancel={event => {
          event.preventDefault()
          closeNote()
        }}
        onClick={event => {
          if (event.target === event.currentTarget) closeNote()
        }}
      >
        {selected && (
          <article className="note-detail">
            <div className="detail-top">
              <button type="button" className="detail-close" onClick={closeNote} aria-label="메모 닫기"><XIcon aria-hidden="true" /></button>
            </div>
            <PublishedPaper fields={selected} />
            {selected.id === picnomId && !selected.link && (
              <a className="detail-link" href={picnomPlay} referrerPolicy="no-referrer">
                바로 플레이 <ArrowUpRightIcon aria-hidden="true" />
              </a>
            )}
          </article>
        )}
      </dialog>
    </main>
  )
}
