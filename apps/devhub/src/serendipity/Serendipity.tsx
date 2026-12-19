import { ArrowLeft, ArrowRight, Bookmark, CircleHelp, Pin, Search, Shuffle, Sparkles, Undo2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { Bloom, Doodle, IdeaArt } from './Artwork'
import {
  cachedIdea, getIdeaRetryAt, getTrends, ideaGenerationEnabled, IdeaRequestError, ideaUnavailableMessage,
  makeIdea, readIdea, subscribeIdeaRetry, type Idea,
} from './api'
import {
  autoTrio, canReplace, cloudWithSources, comboKey, emptyFeed, generalCloud, generalWords, readSavedWord, sameWord, sameWordSource,
  type Keyword, type Trio,
} from './keywords'
import { CardSources, ContinuePanel, Finder, ReplacePanel, Shelf, SourcePanel, type Panel, type Saved } from './Panels'
import { preparedIdea, showNextPrepared, showVisitedPrepared, type PreparedCard } from './prepared'
import './serendipity.css'

const storageKey = 'devhub.serendipity.shelf.v1'
const attemptsKey = 'devhub.serendipity.attempts.v1'
const panelTitles = {
  finder: '키워드 찾기', sources: '트렌드와 공개 작업', shelf: '보관함',
  help: '아이디어 탐색 방법', continue: '아이디어 이어가기', replace: '스티커 바꾸기', 'card-sources': '출처',
}

type Failure = { error: string; retryAt: number; retryable: boolean; kind?: IdeaRequestError['kind']; cookieRepeated?: boolean }
const unavailable: Failure = { error: ideaUnavailableMessage, retryAt: 0, retryable: false, kind: 'disabled' }
type Selection = { words: Trio; locks: Trio<boolean>; cloud: Keyword[]; idea?: Idea; pending?: boolean; failure?: Failure }
type Board = { selection: Selection; entry: number; recent: Trio[]; round: number }

function readShelf(): Saved[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.slice(0, 30).flatMap(value => {
      if (!value || !Array.isArray(value.words) || value.words.length !== 3) return []
      const words: Array<Keyword | null> = value.words.map(readSavedWord)
      const idea = readIdea(value.idea, true)
      return idea && words.every((word): word is Keyword => Boolean(word))
        && new Set(words.map(word => word.label.toLowerCase())).size === 3 ? [{ words: words as Trio, idea }] : []
    })
  } catch { return [] }
}

function readAttempts(): Set<string> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(attemptsKey) ?? '[]')
    return new Set(Array.isArray(value) ? value.filter(key => typeof key === 'string').slice(-128) : [])
  } catch { return new Set() }
}

const retryFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})
const shuffleHint = '고정을 풀고 다시 섞어 보세요.'

function remainingTime(seconds: number) {
  return ([[86_400, '일'], [3600, '시간'], [60, '분'], [1, '초']] as const)
    .flatMap(([unit, label], index) => {
      const count = Math.floor(seconds / unit)
      seconds %= unit
      return count || index === 3 ? [count + label] : []
    }).join(' ')
}

export function Serendipity() {
  const [first, setFirst] = useState<PreparedCard | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let controller: AbortController
    let shown = false
    function start() {
      if (shown || (controller && !controller.signal.aborted)) return
      controller = new AbortController()
      const { signal } = controller
      void showNextPrepared(undefined, signal, card => {
        flushSync(() => setFirst(card))
        shown = true
      }).catch(() => { if (!signal.aborted) setFailed(true) })
    }
    function cancel() { controller?.abort() }
    start()
    window.addEventListener('pagehide', cancel)
    window.addEventListener('pageshow', start)
    return () => {
      cancel()
      window.removeEventListener('pagehide', cancel)
      window.removeEventListener('pageshow', start)
    }
  }, [])
  return first ? <SerendipityBoard first={first} /> : <main id="main" className="serendipity" aria-busy={!failed}>
    <p role="status">{failed ? '아이디어를 열지 못했어요. 페이지를 다시 열어 주세요.' : '아이디어를 열고 있어요.'}</p>
  </main>
}

function SerendipityBoard({ first }: { first: PreparedCard }) {
  const [board, setBoard] = useState<Board>(() => ({
    selection: { ...first, locks: [false, false, false], cloud: generalCloud(first.words) }, entry: 0, recent: [], round: 0,
  }))
  const snapshots = useRef(new Map<number, Selection>([[0, board.selection]]))
  const activeEntry = useRef(0)
  const entryCount = useRef(0)
  const historySession = useRef(crypto.randomUUID())
  const request = useRef<AbortController | null>(null)
  const recommendation = useRef<AbortController | null>(null)
  const [feeds, setFeeds] = useState(() => [emptyFeed('github'), emptyFeed('geeknews')])
  const [feedsLoading, setFeedsLoading] = useState(true)
  const [sourceClock, setSourceClock] = useState(Date.now)
  const [retryClock, setRetryClock] = useState(Date.now)
  const retryAt = useSyncExternalStore(subscribeIdeaRetry, getIdeaRetryAt)
  const cookieConfirmationSeen = useRef(false)
  const attempts = useRef<Set<string> | null>(null)
  const failedAttempts = useRef(new Map<string, Failure>())
  const [saved, setSaved] = useState(readShelf)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [notice, setNotice] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const stickers = useRef<Array<HTMLButtonElement | null>>([])
  const { selection, round } = board
  const { words, locks, idea, pending } = selection
  const failure = !idea && !ideaGenerationEnabled ? unavailable : selection.failure
  const key = comboKey(words)
  const retrySeconds = Math.max(0, Math.ceil((retryAt - retryClock) / 1000))
  const isSaved = saved.some(item => comboKey(item.words) === key)
  const cloud = cloudWithSources(selection.cloud, words, feeds, round)
  const selectedSources = words.filter(word => word.source)
  const originalSources = idea?.sources?.filter(word => !selectedSources.some(other => sameWordSource(word, other))) ?? []

  useEffect(() => {
    document.title = 'Serendipity · DevHub 실험실'
    let controller: AbortController | undefined
    function refresh() {
      if (controller) return
      setSourceClock(Date.now())
      const request = new AbortController()
      controller = request
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(9_000)])
      getTrends(signal).then(next => {
        if (request.signal.aborted) return
        setFeeds(previous => next.map((feed, index) =>
          feed.status === 'unavailable' && previous[index].words.length ? { ...previous[index], status: 'stale' } : feed))
      }).catch(() => {
        if (request.signal.aborted) return
        setFeeds(previous => previous.map(feed => feed.words.length ? { ...feed, status: 'stale' } : feed))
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
    window.history.replaceState({ ...window.history.state, serendipity: historySession.current, entry: activeEntry.current }, '')
    function restore(event: PopStateEvent) {
      if (event.state?.serendipity !== historySession.current) return
      const snapshot = snapshots.current.get(event.state.entry)
      if (!snapshot) return
      recommendation.current?.abort()
      recommendation.current = null
      request.current?.abort()
      activeEntry.current = event.state.entry
      const idea = snapshot.idea ?? cachedIdea(snapshot.words)
      const failure = idea ? undefined : failedAttempts.current.get(comboKey(snapshot.words)) ?? snapshot.failure
      const selection = { ...snapshot, idea, pending: false, failure }
      snapshots.current.set(event.state.entry, selection)
      setBoard(current => ({ ...current, entry: event.state.entry, selection }))
      dialog.current?.close()
      setPanel(null)
      setNotice('')
      setRetryClock(Date.now())
    }
    function cancelOnLeave() {
      recommendation.current?.abort()
      recommendation.current = null
      request.current?.abort()
      const snapshot = snapshots.current.get(activeEntry.current)
      if (snapshot?.pending) {
        const selection = { ...snapshot, pending: false }
        snapshots.current.set(activeEntry.current, selection)
        setBoard(current => ({ ...current, selection }))
      }
    }
    window.addEventListener('popstate', restore)
    window.addEventListener('pagehide', cancelOnLeave)
    return () => {
      recommendation.current?.abort()
      recommendation.current = null
      request.current?.abort()
      window.removeEventListener('pagehide', cancelOnLeave)
      window.removeEventListener('popstate', restore)
    }
  }, [])

  useEffect(() => {
    if (!retryAt) return
    let timer: number
    function tick() {
      const now = Date.now()
      setRetryClock(now)
      if (now < retryAt) timer = window.setTimeout(tick, Math.min(1000, retryAt - now))
    }
    timer = window.setTimeout(tick, 0)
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

  function updateSelection(update: (current: Selection) => Selection) {
    const entry = activeEntry.current
    const selection = update(snapshots.current.get(entry)!)
    snapshots.current.set(entry, selection)
    setBoard(current => current.entry === entry ? { ...current, selection } : current)
  }

  function generate(words: Trio, newSelection = false) {
    if (!ideaGenerationEnabled) return
    if (!newSelection && (retrySeconds > 0 || request.current && !request.current.signal.aborted)) return
    request.current?.abort()
    const key = comboKey(words)
    const visited = attempts.current ??= readAttempts()
    visited.delete(key)
    visited.add(key)
    failedAttempts.current.delete(key)
    if (visited.size > 128) {
      const oldest = visited.values().next().value!
      visited.delete(oldest)
      failedAttempts.current.delete(oldest)
    }
    try { sessionStorage.setItem(attemptsKey, JSON.stringify([...visited])) } catch { /* Keep in-memory history. */ }
    const controller = new AbortController()
    request.current = controller
    updateSelection(current => ({ ...current, pending: true, failure: undefined }))
    const timer = window.setTimeout(async () => {
      try {
        const idea = await makeIdea(words, controller.signal, newSelection)
        if (!controller.signal.aborted) updateSelection(current => ({ ...current, idea, pending: false }))
      } catch (reason) {
        if (controller.signal.aborted) return
        setRetryClock(Date.now())
        const kind = reason instanceof IdeaRequestError ? reason.kind : undefined
        const failure: Failure = {
          error: reason instanceof Error ? reason.message : '아이디어를 만들지 못했어요.',
          retryAt: reason instanceof IdeaRequestError ? reason.retryAt : 0,
          retryable: !(reason instanceof IdeaRequestError) || reason.retryable,
          kind,
          cookieRepeated: kind === 'cookie' && cookieConfirmationSeen.current,
        }
        if (kind === 'cookie') cookieConfirmationSeen.current = true
        failedAttempts.current.set(key, failure)
        updateSelection(current => ({ ...current, failure, pending: false }))
      } finally {
        if (request.current === controller) request.current = null
      }
    }, 350)
    controller.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true })
  }

  function applySelection(next: Selection, create = false) {
    const parent = activeEntry.current
    const previous = snapshots.current.get(parent)!
    const key = comboKey(next.words)
    const sameCombination = create && comboKey(previous.words) === key
    if (!sameCombination) request.current?.abort()
    if (previous.pending) snapshots.current.set(parent, { ...previous, pending: false })
    const idea = next.idea ?? (sameCombination ? previous.idea : undefined)
      ?? preparedIdea(next.words) ?? saved.find(item => comboKey(item.words) === key)?.idea ?? cachedIdea(next.words)
    const selection = {
      ...next, idea,
      pending: !idea && sameCombination && previous.pending,
      failure: idea ? undefined : failedAttempts.current.get(key),
    }
    const entry = ++entryCount.current
    activeEntry.current = entry
    snapshots.current.set(entry, selection)
    window.history.pushState({ ...window.history.state, serendipity: historySession.current, entry }, '')
    setNotice('')
    setBoard(current => ({
      selection, entry, round: current.round + 1,
      recent: [...current.recent.slice(-17), previous.words],
    }))
    if (create && !sameCombination && !idea && !(attempts.current ??= readAttempts()).has(key)) generate(selection.words, true)
  }

  function cancelRecommendation() {
    recommendation.current?.abort()
    recommendation.current = null
  }

  function queueRecommendation(action: (signal: AbortSignal) => Promise<void>) {
    const controller = new AbortController()
    recommendation.current = controller
    void action(controller.signal).catch(() => {
      if (!controller.signal.aborted) setNotice('아이디어를 열지 못했어요. 다시 선택해 주세요.')
    }).finally(() => {
      if (recommendation.current === controller) recommendation.current = null
    })
  }

  function commit(next: Selection, create = false) {
    cancelRecommendation()
    const previous = snapshots.current.get(activeEntry.current)!
    const prepared = preparedIdea(next.words)
    const retained = next.idea ?? (create && comboKey(previous.words) === comboKey(next.words) ? previous.idea : undefined)
    if (prepared && (!retained || (retained.title === prepared.title && retained.description === prepared.description))) {
      queueRecommendation(signal => showVisitedPrepared(next.words, signal, () => {
        flushSync(() => applySelection(next, create))
      }))
      return
    }
    applySelection(next, create)
  }

  function shuffle() {
    if (recommendation.current) return
    if (!locks.some(Boolean)) {
      queueRecommendation(signal => showNextPrepared(words, signal, card => {
        flushSync(() => applySelection({ ...card, locks, cloud: generalCloud(card.words, cloud) }))
      }))
      return
    }
    const next = autoTrio(words, locks, [...board.recent, words], feeds, round + 1)
    commit({ words: next, locks, cloud: generalCloud(next, cloud) }, true)
  }

  function toggleLock(index: number) {
    cancelRecommendation()
    updateSelection(current => {
      const next = [...current.locks] as Trio<boolean>
      next[index] = !next[index]
      return { ...current, locks: next }
    })
  }

  function replace(index: number, keyword: Keyword) {
    if (!canReplace(words, index, keyword)) return
    const next = [...words] as Trio
    next[index] = keyword
    const nextLocks = [...locks] as Trio<boolean>
    if (!sameWord(words[index], keyword)) nextLocks[index] = true
    commit({ words: next, locks: nextLocks, cloud: generalCloud(next, cloud) }, true)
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
        <button className="ser-circle" type="button" disabled={board.entry === 0}
          aria-label="이전 조합" title="이전 조합" onClick={() => window.history.back()}><Undo2 size={20} aria-hidden="true" /></button>
        <button className="ser-shuffle" type="button" disabled={locks.every(Boolean)}
          title={locks.every(Boolean) ? '스티커 고정을 하나 이상 풀어 주세요' : undefined}
          onClick={shuffle}><Shuffle size={19} aria-hidden="true" /> 다시 섞기</button>
      </div>
      {retrySeconds > 0 && <p className="ser-limit" aria-label="새 아이디어 생성 제한">
        <time dateTime={new Date(retryAt).toISOString()}>{retryFormat.format(retryAt)} 한국 시간</time> 이후 다시 시도할 수 있어요.
        <span aria-live="off"> 남은 시간 {remainingTime(retrySeconds)}.</span> {shuffleHint}
      </p>}

      <section className="ser-idea" aria-live="polite" aria-label="아이디어">
        <div className="ser-art"><IdeaArt icons={words.map(word => word.icon)} /></div>
        <div className="ser-idea-copy">
          <h2>{idea?.title ?? (failure?.kind === 'cookie' ? '쿠키 확인이 필요해요'
            : failure?.kind === 'disabled' ? '다른 조합을 살펴보세요'
            : failure ? '아이디어를 만들지 못했어요' : pending ? '아이디어를 만드는 중…' : '생성이 중단됐어요')}</h2>
          {idea ? <>
            <p>{idea.description}</p>
            <div className="ser-meta">
              <button className="ser-next" type="button" aria-haspopup="dialog"
                onClick={event => openPanel({ kind: 'continue' }, event.currentTarget)}>
                <Sparkles size={17} aria-hidden="true" /> 이어가기 <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </> : failure ? <>
            <p>{failure.kind === 'rate-limit' && failure.retryAt && !retrySeconds ? '이제 다시 시도할 수 있어요.'
              : failure.cookieRepeated ? '쿠키가 계속 확인되지 않아요. 브라우저에서 쿠키를 차단했거나 이 연결에서 익명 생성을 지원하지 않을 수 있어요.'
              : failure.error}
              {(failure.kind === 'cookie' || failure.kind === 'rate-limit' && !failure.retryAt) && <> {shuffleHint}</>}</p>
            {failure.retryable && <button type="button" className="ser-next" disabled={retrySeconds > 0}
              onClick={() => generate(words)}>{failure.kind === 'cookie'
                ? failure.cookieRepeated ? '쿠키 확인 후 다시 시도' : '생성 계속하기' : '다시 시도'} <ArrowRight size={15} aria-hidden="true" /></button>}
          </> : <>
            <p>{words.map(word => word.label).join(' × ')}</p>
            {!pending && <button type="button" className="ser-next" disabled={retrySeconds > 0}
              onClick={() => generate(words)}>다시 시도 <ArrowRight size={15} aria-hidden="true" /></button>}
          </>}
          {(selectedSources.length > 0 || originalSources.length > 0) && <button className="ser-next ser-source-button"
            type="button" aria-haspopup="dialog" onClick={event => openPanel({ kind: 'card-sources' }, event.currentTarget)}>
            출처 보기
          </button>}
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
        {panel.kind === 'help' && <p>마음에 드는 단어는 스티커를 눌러 고정할 수 있어요. 다른 단어를 선택하면 바꿀 스티커를 직접 고를 수 있어요. 고정 없이 다시 섞으면 다른 아이디어를 둘러보고, 전에 만난 조합을 고르면 같은 아이디어를 다시 열 수 있어요.
          {ideaGenerationEnabled && ' 새로운 조합은 서버에서 아이디어를 만들 수 있어요.'}</p>}
        {panel.kind === 'sources' && <SourcePanel feeds={feeds} loading={feedsLoading} select={keyword => setPanel({ kind: 'replace', keyword })} />}
        {panel.kind === 'card-sources' && <CardSources selected={selectedSources} original={originalSources} now={sourceClock} />}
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
