import { randomUUID } from 'node:crypto'

const noteCritique = {
  counterpoint: '예시를 본 사람이 더 쉽게 시작한다는 근거가 아직 없어요.',
  test: '예시 유무에 따라 첫 행동을 비교해 보세요.',
}
const scrumCritique = {
  counterpoint: '다섯 명씩 나누면 차이가 우연일 수 있어요.',
  test: '일주일 동안 같은 조건에서 결과가 반복되는지 확인하세요.',
}
const critiqueText = ({ counterpoint, test }) => counterpoint + '\n\n확인 방법 제안. ' + test

export const proposal = {
  secretary: '우선 기록 화면에서 첫 행동을 정하세요. 빈 화면에서 메모로 넘어가는 비율을 확인해 보세요.',
  inventor: '전체 화면을 바꾸기 전에 예시 카드 한 장만 보여주는 작은 실험을 제안해요.',
  critic: critiqueText(noteCritique),
}
export const longNote = '합성 읽음 판정용 메모'
export const longOpinion = Array(30).fill('화면에서 실제로 확인할 수 있는 합성 문장입니다.').join('\n')
export const discussion = '두 그룹에 같은 입력 과제를 주고, 제출까지의 시간을 각각 기록해 보세요.'
export const scrumProposal = {
  secretary: '이번 안건은 예시 카드 한 장의 효과를 먼저 확인하는 것입니다. 비교를 시작할 표본 규모를 정해 주세요.',
  inventor: '비서의 표본 질문을 먼저 풀어볼게요. 다섯 명씩 나눠 첫 행동을 관찰하는 실험부터 시작하세요.',
  critic: critiqueText(scrumCritique),
}

const date = () => new Date().toISOString()
const koreaDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date())
const message = (author, text) => ({ id: randomUUID(), author, text, createdAt: date() })

export function createWorkshopFixture(runTask) {
  const settings = { enabled: true, time: '20:30', timezone: 'Asia/Seoul' }
  const threads = new Map()
  const scrums = []
  const jobs = new Map()
  const activity = () => {
    const roles = [...threads.values()].filter(thread => thread.status === 'queued').map(thread => jobs.get(thread.jobId)?.role)
    return Object.fromEntries(roles.map(role => [role, { queued: roles.filter(entry => entry === role).length, running: 0 }]))
  }

  const summary = thread => {
    const unread = thread.messages.filter(item => item.author !== 'owner' && !thread.seen.has(item.id))
    return {
      unread: unread.length, unreadAuthors: [...new Set(unread.map(item => item.author))],
      firstUnreadMessageId: unread[0]?.id ?? null, unreadMessageIds: unread.map(item => item.id),
    }
  }
  const empty = noteId => ({ noteId, status: 'idle', jobId: null, messages: [], seen: new Set() })
  const response = thread => ({ ...thread, seen: undefined, ...summary(thread) })
  function enqueue(noteId, roles, fail, long = false, jobId = randomUUID()) {
    const thread = threads.get(noteId) ?? empty(noteId)
    threads.set(noteId, thread)
    Object.assign(thread, { status: 'queued', jobId })
    jobs.set(jobId, { role: roles[0], roles, noteId, long })
    setTimeout(() => {
      thread.status = fail ? 'failed' : 'ready'
      if (!fail) {
        for (const role of roles) {
          const text = thread.messages.at(-1)?.text.includes('함께 살펴볼') ? discussion
            : long && role === 'inventor' ? longOpinion : proposal[role]
          thread.messages.push(message(role, text))
        }
      }
    }, 1_000)
  }

  function workshopRoute(path, method, notes, input) {
    if (path === '/api/workshop') {
      const inbox = [...threads.values()].filter(thread => notes.some(note => note.id === thread.noteId))
        .map(thread => {
          const { unread, unreadAuthors, firstUnreadMessageId } = summary(thread)
          const { noteId, status, jobId, messages } = thread
          return { noteId, status, jobId, unread, unreadAuthors, firstUnreadMessageId,
            message: messages.findLast(item => item.author !== 'owner') }
        })
      return [200, { available: true, settings, scrums, inbox, activity: activity() }]
    }
    if (path === '/api/workshop/settings') { Object.assign(settings, input); return [200, settings] }
    if (path === '/api/workshop/scrums') {
      if (scrums.length) return [202, scrums[0]]
      const items = [...threads.values()].filter(thread => thread.status === 'ready' && notes.some(note => note.id === thread.noteId))
        .map(thread => ({ noteId: thread.noteId, messages: [], decision: null }))
      if (!items.length) return [200, null]
      const scrum = { id: randomUUID(), date: koreaDate(), createdAt: date(), status: 'queued', jobId: randomUUID(), items }
      scrums.unshift(scrum)
      setTimeout(() => {
        for (const item of items) item.messages = Object.entries(scrumProposal).map(([role, text]) => message(role, text))
        scrum.status = 'ready'
      }, 700)
      return [202, scrum]
    }
    const noteRoute = path.match(/^\/api\/workshop\/notes\/(\d+)(?:\/(messages|read))?$/)
    if (noteRoute) {
      const noteId = BigInt(noteRoute[1])
      if (!notes.some(note => note.id === noteId)) return [404, {}]
      const thread = threads.get(noteId)
      if (noteRoute[2] === 'messages') {
        enqueue(noteId, [input.role ?? 'inventor'], false)
        const updated = threads.get(noteId)
        updated.messages.push(message('owner', input.text))
        return [202, response(updated)]
      }
      if (noteRoute[2] === 'read') {
        for (const id of input.messageIds ?? [input.messageId]) thread.seen.add(id)
        return [200, summary(thread)]
      }
      return [200, response(thread ?? empty(noteId))]
    }
    const decision = path.match(/^\/api\/workshop\/scrums\/([^/]+)\/items\/(\d+)\/decision$/)
    if (decision) {
      const item = scrums.find(scrum => scrum.id === decision[1])?.items.find(entry => entry.noteId === BigInt(decision[2]))
      if (!item) return [404, {}]
      const task = input.task == null ? null : BigInt(input.task)
      item.decision = { action: input.action, text: input.text, createdAt: date(), taskId: input.action === 'start' ? runTask(task, input.text).id : null }
      return [200, item.decision]
    }
    const retry = path.match(/^\/api\/workshop\/jobs\/([^/]+)\/retry$/)
    if (method === 'POST' && retry) {
      const job = jobs.get(retry[1])
      if (!job) return [404, {}]
      enqueue(job.noteId, job.roles, false, job.long, retry[1])
      return [202, { jobId: retry[1], status: 'queued' }]
    }
    return [404, {}]
  }

  return { workshopRoute, noteCreated: (note, roles = ['inventor']) => enqueue(note.id, roles, note.memo.includes('합성 실패'), note.memo === longNote) }
}

export function syntheticWorkshopModel() {
  let failed = false
  return input => {
    const context = JSON.parse(input.messages[1].content)
    const completion = content => [200, { choices: [{ finish_reason: 'stop', message: { content } }] }]
    if (input.response_format?.json_schema?.name === 'worktable_category') return completion(JSON.stringify({ category: 'development' }))
    if (!failed && context.memo.includes('합성 실패')) { failed = true; return [400, {}] }
    const prompt = input.messages[0].content
    const role = prompt.includes('비평가다.') ? 'critic' : prompt.includes('비서다.') ? 'secretary' : 'inventor'
    const meeting = /회의|스크럼의 발언/.test(prompt)
    const content = prompt.includes('JSON 배열') ? '["inventor"]'
      : role === 'critic' && prompt.includes('counterpoint') ? JSON.stringify(meeting ? scrumCritique : noteCritique)
      : meeting ? scrumProposal[role]
      : context.memo === longNote && role === 'inventor' ? longOpinion
      : context.recent?.some(item => item.text.includes('함께 살펴볼')) || context.ownerQuestion?.includes('함께 살펴볼') ? discussion : proposal[role]
    return completion(content)
  }
}
