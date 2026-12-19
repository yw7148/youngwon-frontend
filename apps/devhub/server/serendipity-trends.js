import { safeFeedText, validKeyword } from '../src/serendipity/keyword-policy.js'

const freshFor = 30 * 60_000
const retryAfter = 2 * 60_000

// A label is added only when its pattern matches a current source entry.
const concepts = [
  ['영상 편집', /video editor|영상 편집/i],
  ['문맥 관리', /context (window|management)|컨텍스트 관리/i],
  ['로컬 추론', /local (inference|llm)|로컬 추론/i],
  ['음성 합성', /text.to.speech|\btts\b|음성 합성/i],
  ['음성 인식', /speech.to.text|transcri(b|p)|음성 인식/i],
  ['운영체제', /operating system|운영체제/i],
  ['민사소송', /민사소송|civil (court|lawsuit|litigation)/i],
  ['개인정보', /privacy|개인정보/i],
  ['공급망', /supply chain|공급망/i],
  ['저작권', /copyright|저작권/i],
  ['지식 그래프', /knowledge graph|지식 그래프/i],
  ['데이터 시각화', /visuali[sz]ation|시각화/i],
  ['셀 편집', /셀을 고치|셀 편집|cell editing/i],
  ['웹 브라우저', /browser|브라우저/i],
  ['실시간 협업', /real.time collaboration|실시간 협업/i],
  ['디자인 시스템', /design system|디자인 시스템/i],
  ['검색 엔진', /search engine|검색 엔진/i],
  ['위성 영상', /satellite imag|위성 영상/i],
  ['인공지능', /artificial intelligence|인공지능/i],
  ['오픈소스', /open.source|오픈소스/i],
  ['에이전트', /\bagents?\b(?!\s+orange\b)|에이전트/i],
  ['메모리 할당', /메모리 할당|memory allocat/i],
  ['바이브 코딩', /바이브 코딩|vibe coding/i],
  ['데이터센터', /데이터센터|data center/i],
  ['WebAssembly', /\bWebAssembly\b/i],
  ['프롬프트', /prompt|프롬프트/i],
  ['클라우드', /\bcloud\b|클라우드/i],
  ['데이터베이스', /database|\bsql\b|데이터베이스/i],
  ['반도체', /semiconductor|반도체/i],
  ['네트워크', /network|네트워크/i],
  ['자동화', /automation|자동화/i],
  ['리눅스', /linux|리눅스/i],
]

function decodeText(text) {
  return text.replace(/<[^>]+>/g, '').replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
    (original, entity) => {
      const key = entity.toLowerCase()
      if (!key.startsWith('#')) return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[key] ?? original
      const number = key.startsWith('#x') ? parseInt(key.slice(2), 16) : Number(key.slice(1))
      return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : ''
    },
  )
}

function xmlText(value = '') {
  const plain = value.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map((part, index) => index % 2 ? part.slice(9, -3) : decodeText(part)).join('')
  return plain.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim()
}

function label(evidence, fallback) {
  const candidate = concepts.find(([, pattern]) => pattern.test(evidence))?.[0] ?? fallback
  if (!safeFeedText(candidate)) return null
  const value = candidate.normalize('NFC').replace(/[._]+/g, '-').replace(/[ -]+/g, ' ').trim()
  return validKeyword(value) ? value : null
}

function distinctKeywords(entries) {
  const result = new Map()
  for (const { keyword, ...source } of entries) {
    if (keyword && !result.has(keyword.toLowerCase())) result.set(keyword.toLowerCase(), { keyword, ...source })
  }
  return [...result.values()].slice(0, 18)
}

export function parseGithubTrending(html) {
  const entries = []
  for (const [, row] of html.matchAll(/<article\b[^>]*class="[^"]*\bBox-row\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi)) {
    const heading = row.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1]
    const repo = heading?.match(/\bhref="\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9_.-]{1,100})"/)
    if (!repo || /^\.+$/.test(repo[2]) || !safeFeedText(repo[1] + '/' + repo[2])) continue
    const description = xmlText(row.match(/<p\b[^>]*class="[^"]*\bcol-9\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1])
    entries.push({
      keyword: label(repo[2] + ' ' + description, repo[2]),
      title: repo[1] + '/' + repo[2],
      url: 'https://github.com/' + repo[1] + '/' + repo[2],
    })
  }
  return distinctKeywords(entries)
}

export function parseGeekNews(xml) {
  const entries = []
  for (const [, entry] of xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) {
    const id = entry.match(/<id>https:\/\/news\.hada\.io\/topic\?id=(\d{1,12})<\/id>/)?.[1]
    const headline = xmlText(entry.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1])
    if (!id || !headline || headline.length > 512 || !safeFeedText(headline)) continue
    const title = headline.slice(0, 180)
    // Accept a recognizable product name at the start of a headline as a fallback.
    const product = title.match(/^(?:Show GN:\s*)?([A-Z][A-Za-z0-9.-]+)\s*(?=[-–—:]\s)/)?.[1] ?? ''
    entries.push({ keyword: label(title, product), title, url: 'https://news.hada.io/topic?id=' + id })
  }
  return distinctKeywords(entries)
}

const sources = [
  { id: 'github', url: 'https://github.com/trending', parse: parseGithubTrending },
  { id: 'geeknews', url: 'https://feeds.feedburner.com/geeknews-feed', parse: parseGeekNews },
]

async function fetchText(url, fetchSource) {
  const response = await fetchSource(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(6_000),
    headers: { 'User-Agent': 'DevHub-Serendipity/1.0' },
  })
  if (!response.ok || !response.body) throw Error('feed unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      bytes += value.byteLength
      if (bytes > 1_200_000) throw Error('feed too large')
      text += decoder.decode(value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function createTrendReader({ fetchSource = fetch, now = Date.now } = {}) {
  const caches = sources.map(source => ({ source, value: null, expires: 0, pending: null }))
  return async () => ({
    sources: await Promise.all(caches.map(async cache => {
      if (now() < cache.expires && !cache.pending) return cache.value
      cache.pending ??= (async () => {
        const { id, url, parse } = cache.source
        try {
          const entries = parse(await fetchText(url, fetchSource))
          if (!entries.length) throw Error('empty feed')
          cache.value = { id, status: 'fresh', updatedAt: new Date(now()).toISOString(), entries }
          cache.expires = now() + freshFor
        } catch {
          cache.value = cache.value?.entries.length
            ? { ...cache.value, status: 'stale' }
            : { id, status: 'unavailable', updatedAt: null, entries: [] }
          cache.expires = now() + retryAfter
        } finally {
          cache.pending = null
        }
        return cache.value
      })()
      return cache.pending
    })),
  })
}

const readTrends = createTrendReader()

export async function serveTrends(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET', 'Cache-Control': 'no-store' }).end()
    return
  }
  const result = await readTrends()
  const isFresh = result.sources.every(source => source.status === 'fresh')
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=60',
    'Vercel-CDN-Cache-Control': isFresh ? 's-maxage=300, stale-while-revalidate=600' : 's-maxage=60',
    'X-Content-Type-Options': 'nosniff',
  }).end(JSON.stringify(result))
}
