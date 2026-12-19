import { access, link, readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createTrendReader } from '../server/serendipity-trends.js'
import {
  labelOf, preparationModel, preparedKey, validPreparedWord, validatePrepared,
} from '../src/serendipity/prepared-format.js'
import {
  applyReviewedLibrary, checkLibrary, exportKeywordReview, libraryDigest, preparationLimit, requestPreparedResponse, writeJson,
} from './serendipity-library.mjs'

const output = fileURLToPath(new URL('../src/serendipity/prepared-ideas.json', import.meta.url))
const windowMs = 61_000
const capPerWindow = 5
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

async function collect(planPath, candidatePath, maxRequests) {
  if (!Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > preparationLimit) {
    throw Error('Pass an explicit --max-requests between 1 and ' + preparationLimit)
  }
  const plan = await readJson(planPath)
  if (!Array.isArray(plan) || !plan.length || plan.length > maxRequests) throw Error('Plan exceeds request cap')
  const base = await readFile(output)
  const { sources } = await createTrendReader()()
  if (sources.some(source => source.status !== 'fresh' || source.entries.length < 2)) {
    throw Error('Both current feeds must have at least two usable terms')
  }
  const keys = new Set(validatePrepared(JSON.parse(base)).filter(entry => entry.origin === 'archive')
    .map(entry => preparedKey(entry.words)))
  const words = plan.map((trio, index) => {
    if (!Array.isArray(trio) || trio.length !== 3) throw Error('Expected three terms in plan row ' + (index + 1))
    const result = trio.map(word => {
      if (typeof word === 'string' && validPreparedWord(word)) return word
      const source = sources.find(item => item.id === word?.feed)
      const match = source?.entries.find(item => item.keyword === word.label)
      const item = match && { feed: source.id, label: match.keyword, title: match.title, url: match.url, observedAt: source.updatedAt }
      if (!validPreparedWord(item)) throw Error('Unknown term or missing feed source in plan row ' + (index + 1))
      return item
    })
    const key = preparedKey(result)
    if (keys.has(key) || new Set(result.map(word => labelOf(word).toLowerCase())).size !== 3) {
      throw Error('Duplicate combination or term in plan row ' + (index + 1))
    }
    keys.add(key)
    return result
  })
  const candidate = { baseDigest: libraryDigest(base), expected: words.length, complete: false, errors: [], entries: [] }
  const candidateFile = resolve(candidatePath)
  const checkpoint = candidateFile + '.pending'
  if (candidateFile === output || checkpoint === output) throw Error('Use a separate candidate path')
  try {
    await access(candidateFile)
    throw Error('The candidate already exists')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  // Create the checkpoint before issuing a request, and refuse concurrent reuse of its path.
  await writeJson(checkpoint, candidate, true)
  const starts = []
  try {
    for (const [index, trio] of words.entries()) {
      if (starts.length >= capPerWindow) {
        await delay(Math.max(0, starts.shift() + windowMs - Date.now()))
      }
      const started = Date.now()
      starts.push(started)
      const keywords = trio.map(labelOf)
      const response = await requestPreparedResponse(keywords)
      console.log(JSON.stringify({
        request: index + 1, keywords, status: response.status, ms: Date.now() - started,
        ...(response.status === 429 && { retryAfter: response.headers.get('Retry-After') }),
      }))
      if (!response.ok) await response.body?.cancel()
      if (!response.ok && response.status !== 503) throw Error('Local Qwen endpoint returned HTTP ' + response.status + ' on request ' + (index + 1))
      const body = response.ok ? await response.json().catch(() => null) : null
      if (response.ok && body?.model !== preparationModel) throw Error('Unexpected model on the local preparation endpoint')
      try {
        if (!body) throw Error('Generation unavailable')
        const { title, description, model } = body
        const entry = { origin: 'local', words: trio, title, description, model, generatedAt: new Date().toISOString() }
        validatePrepared([entry])
        candidate.entries.push(entry)
      } catch {
        candidate.errors.push(index + 1)
        candidate.entries.push(null)
      }
      await writeJson(checkpoint, candidate)
    }
    candidate.complete = true
    await writeJson(checkpoint, candidate)
    await link(checkpoint, candidateFile)
    await rm(checkpoint)
    console.log(JSON.stringify({ planned: plan.length, requests: words.length, rejected: candidate.errors, model: preparationModel }))
  } catch (error) {
    console.error('Collection stopped. Existing library kept. Partial candidates cannot be applied.')
    throw error
  }
}

async function apply(reviewPath) {
  const { candidate, candidateDigest, accept } = await readJson(reviewPath)
  const summary = await applyReviewedLibrary(output, {
    candidate: resolve(reviewPath, '..', candidate), candidateDigest, accept,
  })
  console.log(JSON.stringify(summary))
}

try {
  const { positionals: [action], values } = parseArgs({
    allowPositionals: true,
    options: {
      plan: { type: 'string' }, candidate: { type: 'string' },
      'max-requests': { type: 'string' }, review: { type: 'string' }, output: { type: 'string' },
    },
  })
  if (action === 'collect' && values.plan && values.candidate) {
    await collect(values.plan, values.candidate, Number(values['max-requests']))
  } else if (action === 'apply' && values.review) {
    await apply(values.review)
  } else if (action === 'export-keywords' && values.output) {
    const count = await exportKeywordReview(output, resolve(values.output))
    console.log(JSON.stringify({ version: 1, keywords: count }))
  } else if (action === 'verify') {
    console.log(JSON.stringify(checkLibrary(await readJson(output))))
  } else {
    throw Error('Use collect --plan FILE --candidate FILE --max-requests N, apply --review FILE, export-keywords --output FILE, or verify')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
