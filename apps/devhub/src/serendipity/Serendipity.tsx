import { ArrowLeft, ArrowRight, Bookmark, CircleHelp, Pin, Search, Shuffle, Sparkles, Undo2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bloom, Doodle, IdeaArt } from './Artwork'
import { cachedIdea, getTrends, IdeaRequestError, makeIdea, readIdea, type Idea } from './api'
import {
  autoTrio, cloudWithSources, comboKey, emptyFeed, generalCloud, generalWords, readSavedWord, sameWord,
  seedWords, type Keyword, type Trio,
} from './keywords'
import { ContinuePanel, Finder, ReplacePanel, Shelf, SourceLink, SourcePanel, type Panel, type Saved } from './Panels'
import './serendipity.css'

const storageKey = 'devhub.serendipity.shelf.v1'
const panelTitles = {
  finder: '키워드 찾기', sources: '트렌드와 공개 작업', shelf: '보관함',
  help: '세 단어로 아이디어 만들기', continue: 'AI와 이어가기', replace: '스티커 바꾸기',
}

type Selection = { words: Trio; locks: Trio<boolean>; cloud: Keyword[]; idea?: Idea }
type Board = { selection: Selection; previous: Selection[]; recent: Trio[]; round: number; ready: boolean }
type Generation = { key: string; idea: Idea } | { key: string; error: string; retryAt: number; retryable: boolean }

function readShelf(): Saved[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.slice(0, 30).flatMap(value => {
      if (!value || !Array.isArray(value.words) || value.words.length !== 3) return []
      const words: Array<Keyword | null> = value.words.map(readSavedWord)
      const idea = readIdea(value.idea)
      return idea && words.every((word): word is Keyword => Boolean(word))
        && new Set(words.map(word => word.label.toLowerCase())).size === 3 ? [{ words: words as Trio, idea }] : []
    })
  } catch { return [] }
}

export function Serendipity() {
  const [board, setBoard] = useState<Board>(() => ({
    selection: { words: seedWords, locks: [false, false, false], cloud: generalCloud(seedWords) },
    previous: [], recent: [], round: 0, ready: false,
  }))
  const [feeds, setFeeds] = useState(() => [emptyFeed('github'), emptyFeed('geeknews')])
  const [feedsLoading, setFeedsLoading] = useState(true)
  const [generation, setGeneration] = useState<Generation | null>(null)
  const [retry, setRetry] = useState(0)
  const [retryClock, setRetryClock] = useState(0)
  const [saved, setSaved] = useState(readShelf)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [notice, setNotice] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const stickers = useRef<Array<HTMLButtonElement | null>>([])
  const { selection, ready, round } = board
  const { words, locks } = selection
  const key = comboKey(words)
  const currentResult = generation?.key === key ? generation : null
  const idea = selection.idea ?? cachedIdea(words) ?? (currentResult && 'idea' in currentResult ? currentResult.idea : undefined)
  const failure = currentResult && 'error' in currentResult ? currentResult : null
  const retryAt = failure?.retryAt ?? 0
  const retrySeconds = Math.max(0, Math.ceil((retryAt - retryClock) / 1000))
  const isSaved = saved.some(item => comboKey(item.words) === key)
  const cloud = cloudWithSources(selection.cloud, words, feeds, round)

  useEffect(() => {
    document.title = 'Serendipity · DevHub 실험실'
    let controller: AbortController | undefined
    function refresh() {
      if (controller) return
      const request = new AbortController()
      controller = request
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(9_000)])
      getTrends(signal).then(next => {
        if (request.signal.aborted) return
        setFeeds(previous => next.map((feed, index) =>
          feed.status === 'unavailable' && previous[index].words.length ? { ...previous[index], status: 'stale' } : feed))
        setBoard(current => {
          if (current.ready) return current
          const trend = next.flatMap(feed => feed.words).find(word => !seedWords.some(other => sameWord(word, other)))
          const initial: Trio = trend ? [seedWords[0], seedWords[1], trend] : seedWords
          return { ...current, ready: true, selection: { ...current.selection, words: initial, cloud: generalCloud(initial) } }
        })
      }).catch(() => {
        if (request.signal.aborted) return
        setFeeds(previous => previous.map(feed => feed.words.length ? { ...feed, status: 'stale' } : feed))
        setBoard(current => current.ready ? current : { ...current, ready: true })
      }).finally(() => {
        if (request.signal.aborted) return
        controller = undefined
        setFeedsLoading(false)
      })
    }
    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') refresh()
    }
    refresh()
    const timer = window.setInterval(refreshWhenVisible, 5 * 60_000)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      controller?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [])

  useEffect(() => {
    if (!ready || selection.idea || cachedIdea(words)) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      makeIdea(words, controller.signal).then(
        value => { if (!controller.signal.aborted) setGeneration({ key, idea: value }) },
        reason => {
          if (controller.signal.aborted) return
          setRetryClock(Date.now())
          setGeneration({
            key, error: reason instanceof Error ? reason.message : '아이디어를 만들지 못했어요.',
            retryAt: reason instanceof IdeaRequestError ? reason.retryAt : 0,
            retryable: !(reason instanceof IdeaRequestError) || reason.retryable,
          })
        },
      )
    }, 350)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [ready, key, words, selection.idea, retry])

  useEffect(() => {
    if (!retryAt) return
    let timer: number
    function tick() {
      const now = Date.now()
      setRetryClock(now)
      if (now < retryAt) timer = window.setTimeout(tick, Math.min(1000, retryAt - now))
    }
    timer = window.setTimeout(tick, Math.min(1000, Math.max(0, retryAt - Date.now())))
    return () => window.clearTimeout(timer)
  }, [retryAt])

  useLayoutEffect(() => {
    if (!panel || !dialog.current) return
    if (!dialog.current.open) dialog.current.showModal()
    if (panel.kind === 'replace') {
      const button = dialog.current.querySelector<HTMLButtonElement>('.ser-replace button')
        ?? dialog.current.querySelector<HTMLButtonElement>('.ser-panel-header button')
      button?.focus()
    }
  }, [panel])

  function openPanel(value: Panel, element: HTMLElement) {
    trigger.current = element
    setPanel(value)
  }

  function closePanel(focus?: HTMLElement | null) {
    dialog.current?.close()
    setPanel(null)
    const target = focus ?? trigger.current
    if (target?.isConnected) target.focus({ preventScroll: true })
  }

  function commit(next: Selection) {
    setNotice('')
    setGeneration(null)
    setBoard(current => {
      const previous = { ...current.selection, idea: current.selection.idea ?? cachedIdea(current.selection.words) }
      return {
        selection: next, previous: [...current.previous.slice(-31), previous],
        ready: true, round: current.round + 1,
        recent: [...current.recent.slice(-17), current.selection.words],
      }
    })
  }

  function shuffle() {
    const next = autoTrio(words, locks, board.recent, feeds, round + 1)
    commit({ words: next, locks, cloud: generalCloud(next, cloud) })
  }

  function undo() {
    const previous = board.previous.at(-1)
    if (!previous) return
    setNotice('')
    setGeneration(null)
    setBoard({ ...board, selection: previous, previous: board.previous.slice(0, -1) })
  }

  function toggleLock(index: number) {
    const next = [...locks] as Trio<boolean>
    next[index] = !locks[index]
    setBoard({ ...board, ready: true, selection: { ...selection, locks: next } })
  }

  function replace(index: number, keyword: Keyword) {
    if (words.some(word => sameWord(word, keyword))) return
    const next = [...words] as Trio
    next[index] = keyword
    const nextLocks = [...locks] as Trio<boolean>
    nextLocks[index] = true
    commit({ words: next, locks: nextLocks, cloud: generalCloud(next, cloud) })
    closePanel(stickers.current[index])
  }

  function writeShelf(next: Saved[]) {
    setSaved(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      return true
    } catch {
      setNotice('브라우저에 보관하지 못했어요. 이 화면을 닫으면 변경사항이 사라져요.')
      return false
    }
  }

  function saveIdea() {
    if (!idea) return
    const next = isSaved
      ? saved.filter(item => comboKey(item.words) !== key)
      : [{ words, idea }, ...saved].slice(0, 30)
    if (writeShelf(next)) setNotice(isSaved ? '보관함에서 뺐어요.' : '아이디어를 보관했어요.')
  }

  return <main id="main" className="serendipity" tabIndex={-1}>
    <a className="ser-back" href="/#lab"><ArrowLeft size={17} aria-hidden="true" /> 실험실</a>
    <div className="ser-paper">
      <header className="ser-header">
        <h1><Bloom />Serendipity</h1>
        <div className="ser-tools">
          <button type="button" className="ser-pill" aria-label="보관함 열기" aria-haspopup="dialog"
            onClick={event => openPanel({ kind: 'shelf' }, event.currentTarget)}>
            <Bookmark size={17} aria-hidden="true" /><span>보관함</span><b>{saved.length}</b>
          </button>
          <button type="button" className="ser-circle" aria-label="사용 방법" aria-haspopup="dialog"
            onClick={event => openPanel({ kind: 'help' }, event.currentTarget)}><CircleHelp size={20} aria-hidden="true" /></button>
        </div>
      </header>

      <div className="ser-garden" role="group" aria-label="키워드 구름">
        <svg viewBox="0 0 1000 400" preserveAspectRatio="none" className="ser-thread" aria-hidden="true">
          <path d="M259 177C294 80 439 113 549 106C762 91 855 193 684 262" />
        </svg>
        <Doodle icon="moon" className="ser-deco ser-deco-moon" />
        <Doodle icon="cloud" className="ser-deco ser-deco-cloud" />
        <Doodle icon="flower" className="ser-deco ser-deco-flower" />
        <Doodle icon="shine" className="ser-deco ser-deco-shine" />
        {words.map((word, index) => <button type="button" key={index}
          ref={node => { stickers.current[index] = node }}
          className={`ser-sticker ser-sticker-${index}`} aria-label={`${word.label} 고정`}
          aria-pressed={locks[index]} title={`${word.category} · 고정 전환`} onClick={() => toggleLock(index)}>
          <Doodle icon={word.icon} className="ser-mini" />
          <span>{word.label}</span><Pin className="ser-pin" fill={locks[index] ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>)}
        {cloud.map((word, index) => <button type="button" className={`ser-word ser-word-${index}`}
          key={word.category + '/' + word.label + '/' + index} title={word.label + ' · ' + word.category}
          aria-label={`${word.label} 선택`} aria-haspopup="dialog"
          onClick={event => openPanel({ kind: 'replace', keyword: word }, event.currentTarget)}>
          {word.kind === 'trend' && <Sparkles size={15} aria-hidden="true" />}
          {word.kind === 'work' && <i className="ser-dot" aria-hidden="true" />}
          <span>{word.label}</span>
        </button>)}
      </div>

      <div className="ser-legend">
        <button type="button" className="ser-pill" aria-haspopup="dialog"
          onClick={event => openPanel({ kind: 'sources' }, event.currentTarget)}>
          <Sparkles size={14} aria-hidden="true" /> 트렌드 <span aria-hidden="true">·</span> <i className="ser-dot" aria-hidden="true" /> 공개 작업
          {!feedsLoading && feeds.some(feed => feed.status !== 'fresh') && <span className="ser-feed-status">연결 지연</span>}
        </button>
        <span><Pin size={14} fill="currentColor" aria-hidden="true" /> 고정</span>
        <button type="button" className="ser-pill" aria-label="키워드 찾기" aria-haspopup="dialog"
          onClick={event => openPanel({ kind: 'finder' }, event.currentTarget)}>
          <Search size={15} aria-hidden="true" /> {generalWords.length.toLocaleString('ko-KR')}개 단어
        </button>
      </div>
      <div className="ser-actions">
        <button className="ser-circle" type="button" disabled={!board.previous.length}
          aria-label="이전 조합" title="이전 조합" onClick={undo}><Undo2 size={20} aria-hidden="true" /></button>
        <button className="ser-shuffle" type="button" disabled={locks.every(Boolean)}
          title={locks.every(Boolean) ? '스티커 고정을 하나 이상 풀어 주세요' : undefined}
          onClick={shuffle}><Shuffle size={19} aria-hidden="true" /> 다시 섞기</button>
      </div>

      <section className="ser-idea" aria-live="polite" aria-label="생성된 아이디어">
        <div className="ser-art"><IdeaArt icons={words.map(word => word.icon)} /></div>
        <div className="ser-idea-copy">
          <h2>{idea?.title ?? (failure ? '아이디어를 만들지 못했어요' : '아이디어를 만드는 중…')}</h2>
          {idea ? <>
            <p>{idea.description}</p>
            <div className="ser-meta">
              <button className="ser-next" type="button" aria-haspopup="dialog"
                onClick={event => openPanel({ kind: 'continue' }, event.currentTarget)}>
                <Sparkles size={17} aria-hidden="true" /> AI와 이어가기 <ArrowRight size={14} aria-hidden="true" />
              </button>
              <small>모델 · {idea.model}</small>
            </div>
          </> : failure ? <>
            <p>{retryAt && !retrySeconds ? '이제 다시 시도할 수 있어요.' : failure.error}
              {retrySeconds > 0 && <span aria-live="off"> {retrySeconds}초 후 다시 시도해 주세요.</span>}</p>
            {failure.retryable && <button type="button" className="ser-next" disabled={retrySeconds > 0}
              onClick={() => { setGeneration(null); setRetry(value => value + 1) }}>다시 시도 <ArrowRight size={15} aria-hidden="true" /></button>}
          </> : <p>{words.map(word => word.label).join(' × ')}</p>}
          <div className="ser-related">{words.filter(word => word.source).map(word => <SourceLink key={word.label} word={word} compact />)}</div>
        </div>
        {idea && <button className="ser-save ser-circle" type="button" aria-label="아이디어 보관" aria-pressed={isSaved}
          onClick={saveIdea}><Bookmark size={20} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" /></button>}
      </section>
      <span className="ser-notice" role="status">{notice}</span>
    </div>

    <dialog ref={dialog} className="ser-panel" aria-labelledby="ser-panel-title"
      onCancel={event => { event.preventDefault(); closePanel() }}
      onClick={event => { if (event.target === event.currentTarget) closePanel() }}>
      {panel && <div className="ser-panel-body">
        <div className="ser-panel-header">
          <h2 id="ser-panel-title">{panelTitles[panel.kind]}</h2>
          <button type="button" className="ser-circle" aria-label="닫기" onClick={() => closePanel()}><X size={19} aria-hidden="true" /></button>
        </div>
        {panel.kind === 'help' && <p>스티커를 누르면 단어가 고정돼요. 다른 단어를 누르면 고정 여부와 관계없이 바꿀 스티커를 직접 고를 수 있어요. 다시 섞기를 누르면 고정한 단어를 남겨 두고 나머지를 섞어요.</p>}
        {panel.kind === 'sources' && <SourcePanel feeds={feeds} loading={feedsLoading} select={keyword => setPanel({ kind: 'replace', keyword })} />}
        {panel.kind === 'finder' && <Finder words={words} feeds={feeds} select={keyword => setPanel({ kind: 'replace', keyword })} />}
        {panel.kind === 'replace' && <ReplacePanel keyword={panel.keyword} words={words} locks={locks} replace={index => replace(index, panel.keyword)} />}
        {panel.kind === 'continue' && idea && <ContinuePanel words={words} idea={idea} />}
        {panel.kind === 'shelf' && <Shelf saved={saved} restore={item => {
          commit({ ...item, locks: [false, false, false], cloud: generalCloud(item.words) })
          closePanel()
        }} remove={item => { writeShelf(saved.filter(other => other !== item)) }} />}
      </div>}
    </dialog>
  </main>
}
