import { createHash, randomUUID } from 'node:crypto'
import { link, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import groups from '../src/serendipity/words.json' with { type: 'json' }
import { directTerms, labelOf, publicWork, validatePrepared } from '../src/serendipity/prepared-format.js'
import { validKeyword } from '../src/serendipity/keyword-policy.js'

const feeds = ['github', 'geeknews']
const maxFeedAge = 24 * 60 * 60_000
export const preparationLimit = 16

export function libraryDigest(text) {
  return createHash('sha256').update(text).digest('hex')
}

export function requestPreparedResponse(keywords, fetchSource = fetch) {
  return fetchSource('http://127.0.0.1:18781/internal/serendipity/prepare', {
    method: 'POST', redirect: 'error', credentials: 'omit',
    headers: { 'Content-Type': 'application/json', 'X-Devhub-Serendipity-Prepare': 'local-qwen' },
    body: JSON.stringify({ keywords }), signal: AbortSignal.timeout(45_000),
  })
}

export function writeJson(path, value, exclusive = false) {
  return writeFile(path, JSON.stringify(value, null, 2) + '\n', { flag: exclusive ? 'wx' : 'w', mode: 0o600 })
}

function sourceTimes(local) {
  const dates = new Map()
  for (const entry of local) {
    for (const word of entry.words) {
      if (typeof word === 'string') continue
      const previous = dates.get(word.feed)
      if (previous && previous !== word.observedAt) throw Error('Mixed source snapshots for ' + word.feed)
      dates.set(word.feed, word.observedAt)
    }
  }
  return dates
}

export function checkLibrary(entries) {
  validatePrepared(entries)
  const local = entries.filter(entry => entry.origin === 'local')
  const general = new Set(entries.flatMap(entry => entry.words.filter(word => typeof word === 'string')))
  if (entries.length < 12 || general.size < 10) throw Error('Insufficient prepared variety')
  const observations = sourceTimes(local)
  for (const feed of feeds) {
    if (!observations.has(feed)) throw Error('At least one reviewed live term is needed from ' + feed)
  }
  const editorial = entries.filter(entry => entry.origin === 'editorial').length
  return { cards: entries.length, archive: entries.length - local.length - editorial, editorial, local: local.length, duplicates: 0 }
}

function requireCurrent(local, now) {
  const current = value => Date.parse(value) <= now && now - Date.parse(value) <= maxFeedAge
  if (local.some(entry => entry.origin !== 'local' || !current(entry.generatedAt)
    || entry.words.some(word => typeof word !== 'string' && !current(word.observedAt)))) {
    throw Error('A current reviewed collection is required')
  }
}

export async function applyReviewedLibrary(output, { candidate, candidateDigest, accept }, now = Date.now()) {
  const temp = output + '.' + randomUUID()
  const lockPath = output + '.lock'
  const lock = await open(lockPath, 'wx', 0o600)
  try {
    const reviewed = await readFile(candidate)
    if (candidateDigest !== libraryDigest(reviewed)) throw Error('The candidate changed since review')
    const batch = JSON.parse(reviewed)
    if (batch.complete !== true || batch.expected !== batch.entries?.length || batch.expected > preparationLimit
      || !Array.isArray(batch.entries) || batch.entries.some(entry => entry?.origin !== 'local')
      || !Array.isArray(batch.errors) || batch.errors.length > 0) {
      throw Error('The candidate batch must complete without failed rows')
    }
    const entries = validatePrepared(batch.entries)
    if (!Array.isArray(accept) || !accept.length || new Set(accept).size !== accept.length
      || accept.some(index => !Number.isInteger(index) || index < 1 || index > batch.expected)) {
      throw Error('List valid reviewed candidate numbers in accept')
    }
    const selected = accept.map(index => entries[index - 1])
    const before = await readFile(output)
    const previous = validatePrepared(JSON.parse(before))
    const next = [...previous.filter(entry => entry.origin !== 'local'), ...selected]
    const summary = checkLibrary(next)
    if (JSON.stringify(next) === JSON.stringify(previous)) return summary
    requireCurrent(selected, now)
    const previousLocal = previous.filter(entry => entry.origin === 'local')
    const latestGeneration = previousLocal.reduce((latest, entry) => Math.max(latest, Date.parse(entry.generatedAt)), 0)
    if (selected.some(entry => Date.parse(entry.generatedAt) <= latestGeneration)) {
      throw Error('The candidate generation must be newer than the installed library')
    }
    const previousSources = sourceTimes(previousLocal)
    const nextSources = sourceTimes(selected)
    for (const [feed, date] of previousSources) {
      if (nextSources.get(feed) <= date) throw Error('The candidate source snapshot must be newer for ' + feed)
    }
    if (batch.baseDigest !== libraryDigest(before)) throw Error('The prepared library changed since collection')
    await writeJson(temp, next, true)
    if (!(await readFile(output)).equals(before)) throw Error('The prepared library changed during review')
    await rename(temp, output)
    return summary
  } finally {
    await lock.close()
    await rm(lockPath)
    await rm(temp, { force: true })
  }
}

export async function exportKeywordReview(output, destination, now = Date.now()) {
  const entries = JSON.parse(await readFile(output, 'utf8'))
  checkLibrary(entries)
  requireCurrent(entries.filter(entry => entry.origin === 'local'), now)
  const keywords = [...new Set([
    ...groups.flatMap(group => group.entries),
    ...directTerms.map(word => word.label),
    ...publicWork.map(word => word.label),
    ...entries.flatMap(entry => entry.words.map(labelOf)),
  ].map(label => label.normalize('NFC').toLowerCase()))].sort()
  const contents = { version: 1, keywords }
  if (keywords.length < 3 || keywords.length > 8192 || !keywords.every(validKeyword)
    || Buffer.byteLength(JSON.stringify(contents, null, 2) + '\n') > 512 * 1024) {
    throw Error('The exported keyword list exceeds the public keyword contract')
  }
  const temp = destination + '.' + randomUUID()
  try {
    await writeJson(temp, contents, true)
    await link(temp, destination)
  } finally {
    await rm(temp, { force: true })
  }
  return keywords.length
}
