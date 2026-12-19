import { ArrowDownRight, ChevronLeft, ChevronRight, Pin, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { canReplace, categories, feedInfo, selectableWords, sameWord, type Feed, type Keyword, type Trio, workWords } from './keywords'
import type { Idea } from './api'

export type Saved = { words: Trio; idea: Idea }
export type Panel = { kind: 'finder' | 'sources' | 'card-sources' | 'shelf' | 'help' | 'continue' } | { kind: 'replace'; keyword: Keyword }

export function sourceName(word: Keyword) {
  return word.source?.feed ? feedInfo[word.source.feed].label : '공개 작업'
}

function SourceLink({ word, observed = false, now = 0 }: { word: Keyword; observed?: boolean; now?: number }) {
  if (!word.source) return null
  const timestamp = word.source.observedAt
  const old = timestamp && now - Date.parse(timestamp) > 24 * 60 * 60_000
  return <a href={word.source.url} target="_blank" rel="noopener noreferrer" title={word.source.title}>
    {word.source.title}
    {observed && timestamp && <> · {old ? '과거 표본 ' : ''}<time dateTime={timestamp}>
      {new Date(timestamp).toLocaleDateString('ko-KR')}
    </time></>} <ArrowDownRight size={13} aria-hidden="true" />
  </a>
}

export function CardSources({ selected, original, now }: { selected: Keyword[]; original: Keyword[]; now: number }) {
  return <div className="ser-source-list">
    {[
      { title: '선택한 단어 출처', words: selected },
      { title: '아이디어 원래 출처', words: original },
    ].filter(section => section.words.length > 0).map(({ title, words }) => <section key={title} aria-label={title}>
      <h3>{title}</h3>
      <ul>{words.map(word => <li key={word.label}><small>{sourceName(word)} · {word.label}</small>
        <SourceLink word={word} observed now={now} />
      </li>)}</ul>
    </section>)}
  </div>
}

export function SourcePanel({ feeds, loading, select }: { feeds: Feed[]; loading: boolean; select: (word: Keyword) => void }) {
  return <div className="ser-source-list">
    {loading && <p role="status">실제 목록을 불러오는 중이에요.</p>}
    {feeds.map(feed => <section key={feed.id} aria-label={feedInfo[feed.id].label}>
      <h3>{feedInfo[feed.id].label}</h3>
      {feed.status !== 'fresh' && <p>{feed.status === 'stale' ? '마지막으로 받은 목록이에요.' : '현재 목록을 불러올 수 없어요.'}</p>}
      <ul>{feed.words.map(word => <li key={word.label}>
        <button type="button" className="ser-term" onClick={() => select(word)}>{word.label}</button>
      </li>)}</ul>
      <details>
        <summary>출처 보기</summary>
        <p><a href={feedInfo[feed.id].url} target="_blank" rel="noopener noreferrer">{feedInfo[feed.id].label} 목록</a>
          {feed.updatedAt && <> · <time dateTime={feed.updatedAt}>{new Date(feed.updatedAt).toLocaleString('ko-KR')}</time></>}</p>
        <ul>{feed.words.map(word => <li key={word.label}><SourceLink word={word} /></li>)}</ul>
      </details>
    </section>)}
    <section aria-label="공개 작업">
      <h3>공개 작업</h3>
      <ul>{workWords.map(word => <li key={word.label}>
        <button type="button" className="ser-term" onClick={() => select(word)}>{word.label}</button>
      </li>)}</ul>
      <details><summary>출처 보기</summary>
        <ul>{workWords.map(word => <li key={word.label}><SourceLink word={word} /></li>)}</ul>
      </details>
    </section>
  </div>
}

export function Finder({ words, feeds, select }: { words: Trio; feeds: Feed[]; select: (word: Keyword) => void }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(0)
  const search = query.trim().normalize('NFC').toLowerCase()
  const feedWords = feeds.flatMap(feed => feed.words)
  const available = [...feedWords, ...workWords, ...selectableWords.filter(word => !feedWords.some(other => sameWord(word, other)))]
  const matches = available.filter(word => (!category || word.category === category)
    && (!search || [word.label, word.category].some(value => value.toLowerCase().includes(search))))
  const size = 36
  const total = Math.ceil(matches.length / size)
  return <>
    <p>단어를 찾고 바꿀 스티커를 골라요.</p>
    <div className="ser-finder">
      <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0) }}
        placeholder="부동산, 철새…" aria-label="키워드 검색" />
      <select value={category} onChange={event => { setCategory(event.target.value); setPage(0) }} aria-label="분야 필터">
        <option value="">모든 분야</option>
        {[...feeds.map(feed => feedInfo[feed.id].label), '공개 작업', ...categories].map(value =>
          <option value={value} key={value}>{value}</option>)}
      </select>
    </div>
    <div className="ser-results" aria-label="검색 결과">
      {matches.slice(page * size, (page + 1) * size).map(word =>
        <button className="ser-term" type="button" key={word.category + '/' + word.label}
          disabled={!words.some((_, index) => canReplace(words, index, word))}
          title={word.category} onClick={() => select(word)}>{word.label}</button>)}
      {matches.length === 0 && <p>찾는 단어가 없어요.</p>}
    </div>
    <div className="ser-pages">
      <small role="status">{matches.length.toLocaleString('ko-KR')}개{total > 0 && ` · ${page + 1} / ${total}쪽`}</small>
      {total > 1 && <div>
        <button className="ser-circle" type="button" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="이전 검색 결과"><ChevronLeft size={17} /></button>
        <button className="ser-circle" type="button" disabled={page + 1 >= total} onClick={() => setPage(page + 1)} aria-label="다음 검색 결과"><ChevronRight size={17} /></button>
      </div>}
    </div>
  </>
}

export function ReplacePanel({ keyword, words, locks, replace }: { keyword: Keyword; words: Trio; locks: Trio<boolean>; replace: (index: number) => void }) {
  const selected = !words.some((_, index) => canReplace(words, index, keyword))
  return <>
    <p>{selected ? `‘${keyword.label}’은 이미 선택했어요.` : `‘${keyword.label}’로 바꿀 스티커를 골라요.`}</p>
    {keyword.source && <details><summary>출처 보기</summary><SourceLink word={keyword} /></details>}
    {!selected && <div className="ser-replace">
      {words.map((word, index) => <button key={word.label} type="button"
        disabled={!canReplace(words, index, keyword)} onClick={() => replace(index)}>
        {word.label}{locks[index] && <Pin size={14} aria-label="고정됨" />}
      </button>)}
    </div>}
  </>
}

export function Shelf({ saved, restore, remove }: { saved: Saved[]; restore: (item: Saved) => void; remove: (item: Saved) => void }) {
  if (!saved.length) return <p>아이디어 카드의 보관 아이콘을 누르면 여기에 담겨요.</p>
  return <ul className="ser-saved">
    {saved.map(item => <li key={item.words.map(word => word.label).join('/')}>
      <button type="button" onClick={() => restore(item)}>
        <strong>{item.idea.title}</strong>
        <small>{item.words.map(word => word.label).join(' × ')}</small>
      </button>
      <button type="button" className="ser-circle" aria-label={`${item.idea.title} 아이디어 삭제`} onClick={() => remove(item)}><Trash2 size={17} /></button>
    </li>)}
  </ul>
}

export function ContinuePanel({ words, idea }: { words: Trio; idea: Idea }) {
  const [copyStatus, setCopyStatus] = useState('')
  const text = `다음 키워드를 연결한 아이디어를 함께 발전시켜 줘.\n\n키워드: ${words.map(word => word.label).join(' × ')}\n제목: ${idea.title}\n사용 장면: ${idea.description}\n\n이 아이디어를 가장 먼저 써 볼 사람과 그 사람이 겪는 문제를 구체화하고, 작게 시험할 방법을 제안해 줘.`
  return <>
    <p>문장을 복사해서 이어갈 대화에 붙여 넣으세요.</p>
    <textarea aria-label="대화 시작 문장" readOnly value={text} rows={7} />
    <button className="ser-shuffle" type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setCopyStatus('대화 문장을 복사했어요.') }
      catch { setCopyStatus('문장을 선택해 직접 복사해 주세요.') }
    }}>대화 문장 복사</button>
    <small role="status">{copyStatus}</small>
  </>
}
