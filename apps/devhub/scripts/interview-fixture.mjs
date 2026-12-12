import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { stringify } from 'lossless-json'

const interviewPattern = /^\/api\/interviews\/notes\/(\d+)(?:\/([^/]+)\/(answers|draft|state|retry))?$/
const keys = ['audience', 'situation', 'pain', 'desiredChange', 'successCriteria']
const quote = (value, kind, text = value, locked = false) => ({
  value, source: 'owner', evidence: [{ kind, text }], locked,
})
const assumption = value => ({ value, source: 'inference', evidence: [], locked: false })

export const firstQuestion = '동네 도서관의 책을 찾기 어려운 사람은 누구인가요?'
export const firstAnswer = '주말에 아이와 처음 방문한 보호자가 대출 가능한 그림책을 찾기 어렵습니다.'
export const secondQuestion = '보호자가 필요한 책을 찾았다고 판단할 수 있는 행동은 무엇인가요?'
export const manualCriterion = '보호자가 2분 안에 대출 가능 그림책의 서가 위치를 확인한다.'
const firstIdea = '동네 도서관에서 찾으려는 책의 위치 보여주기'
const secondIdea = '전시실에서 작품 설명을 쉽게 찾기'
export const interviewNotes = [
  { id: 9007199254740995n, memo: firstIdea },
  { id: 9007199254740996n, memo: secondIdea },
]

export function createInterviewFixture() {
  const interviews = new Map()
  const requests = new Map()
  let heldRead
  let droppedMutation
  let submitFailure
  let unconfigured = false

  return {
    holdNextRead(noteId, release) { heldRead = { noteId, release } },
    dropNextMutation(path) { droppedMutation = path },
    failNextTurn() { submitFailure = true },
    setModelConfigured(configured) { unconfigured = !configured },
    async handle(req, res, readBody, respond) {
      const match = req.url.match(interviewPattern)
      if (!match) return respond(res, 404, {})
      const [, id, interviewId, suffix] = match
      const noteId = BigInt(id)
      const note = interviewNotes.find(item => item.id === noteId)
      if (!note) return respond(res, 404, {})
      let interview = interviews.get(noteId) ?? null
      const envelope = () => ({ noteId, interview })
      if (req.method === 'GET' && !suffix) {
        if (heldRead?.noteId === noteId) {
          const { release } = heldRead
          heldRead = undefined
          await release
        }
        return respond(res, 200, envelope())
      }

      const body = await readBody(req)
      assert.match(body.requestId, /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/)
      const fingerprint = stringify({ path: req.url, method: req.method, body })
      const previous = requests.get(body.requestId)
      if (previous) {
        if (previous.fingerprint !== fingerprint) return respond(res, 409, {})
        return respond(res, previous.status, previous.data)
      }
      if (suffix && (!interview || interview.id !== interviewId)) return respond(res, 404, {})
      if (suffix && Number(body.revision) !== interview.revision) return respond(res, 409, {})

      function queue(settle) {
        interview.status = 'queued'
        interview.revision++
        setTimeout(() => {
          settle()
          interview.status = 'ready'
          interview.revision++
        }, 300)
        return 202
      }

      let status
      if (!suffix && req.method === 'POST') {
        if (unconfigured) return respond(res, 503, {})
        if (interview) return respond(res, 409, {})
        interview = {
          id: randomUUID(), state: 'draft', status: 'queued', revision: 0, question: null,
          fields: Object.fromEntries(keys.map(key => [key, null])), turns: [],
        }
        interviews.set(noteId, interview)
        if (submitFailure) {
          submitFailure = false
          interview.status = 'failed'
          interview.revision++
          status = 202
        } else {
          status = queue(() => {
            interview.question = noteId === interviewNotes[0].id ? firstQuestion : '누가 전시실에서 설명을 찾나요?'
            interview.fields.audience = assumption('방문자')
          })
        }
      } else if (suffix === 'retry' && req.method === 'POST' && interview.status === 'failed') {
        status = queue(() => { interview.question = '누가 전시실에서 설명을 찾나요?' })
      } else if (suffix === 'answers' && req.method === 'POST' && interview.status === 'ready' && interview.state === 'draft') {
        const question = interview.question
        status = queue(() => {
          interview.turns.push({ question, answer: body.answer })
          interview.question = secondQuestion
          const next = {
            audience: quote('아이와 처음 방문한 보호자', 'answer', body.answer),
            situation: quote('주말에 아이와 처음 방문할 때', 'answer', body.answer),
            pain: quote('대출 가능한 그림책의 위치를 찾기 어렵다.', 'answer', body.answer),
            desiredChange: assumption('대출 가능 여부와 정확한 서가 위치를 한 화면에서 파악한다.'),
            successCriteria: assumption('보호자가 대출 가능한 그림책 한 권의 서가 위치를 찾는다.'),
          }
          for (const key of keys) if (!interview.fields[key]?.locked) interview.fields[key] = next[key]
        })
      } else if (suffix === 'draft' && req.method === 'PUT' && interview.status === 'ready' && interview.state === 'draft') {
        for (const [key, value] of Object.entries(body.fields)) interview.fields[key] = quote(value, 'manual', value, true)
        interview.revision++
        status = 200
      } else if (suffix === 'state' && req.method === 'PUT' && interview.status === 'ready' &&
        (body.action === 'confirm' && interview.state === 'draft' || body.action === 'reopen' && interview.state === 'confirmed')) {
        interview.state = body.action === 'confirm' ? 'confirmed' : 'draft'
        interview.revision++
        status = 200
      } else {
        return respond(res, 409, {})
      }

      const data = structuredClone(envelope())
      requests.set(body.requestId, { fingerprint, status, data })
      if (droppedMutation && droppedMutation === suffix) {
        droppedMutation = undefined
        return respond(res, 504, {})
      }
      return respond(res, status, data)
    },
  }
}
