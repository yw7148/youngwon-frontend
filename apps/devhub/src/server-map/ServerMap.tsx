import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronDown, LayoutGrid, Layers3, Pause, Play, RotateCcw, Send } from 'lucide-react'
import { RouteDiagram } from './RouteDiagram'
import { measure, requests, usesBrowser } from './measurement'
import type { Observation } from './measurement'
import { makePlan, requestName, services, stepNames } from './scenarios'
import type { Scenario } from './scenarios'
import { nodes } from './topology'
import type { NodeId } from './topology'
import { projects } from './archives'
import { Starter } from '../server-map-starter/Starter'
import { scopeForSelection } from '../server-map-starter/catalog.js'
import './server-map.css'

const speeds = [1, 2, 0.5]
const emptyRoute: NodeId[] = []

const checkedTime = new Intl.DateTimeFormat('ko-KR', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23', timeZone: 'Asia/Seoul',
})

function Outcome({ reading }: { reading: Observation }) {
  const scope = {
    browser: '브라우저 → 공개 주소',
    server: 'DevHub 중계 → 공개 주소',
    connection: '브라우저 → DevHub 중계',
  }[reading.scope]
  const detail = {
    ok: '',
    http: '공개 주소가 오류를 반환했습니다.',
    format: '예상한 응답 형식이 도착하지 않았습니다.',
    timeout: '제한 시간 안에 응답을 확인하지 못했습니다.',
    network: '공개 주소의 응답을 확인하지 못했습니다.',
    probe: '중계에서 측정 결과를 받지 못했습니다.',
  }[reading.outcome]
  return <>
    <p className="map-outcome" data-result={reading.outcome === 'ok' ? 'success' : 'error'}>
      <strong>{reading.outcome === 'ok' ? '응답 성공' : '응답 실패'}</strong>
      {reading.status !== null && <span className="map-mono">{reading.scope === 'connection' ? '중계 ' : ''}HTTP {reading.status}</span>}
    </p>
    {detail && <p>{detail}</p>}
    <p className="map-metrics">
      <span>{scope} · {reading.scope === 'connection' ? '결과 대기' : '응답 헤더까지'}</span>
      <strong className="map-mono">{reading.durationMs.toLocaleString('ko-KR')} ms</strong>
      <time dateTime={reading.checkedAt}>{checkedTime.format(new Date(reading.checkedAt))} KST 확인</time>
    </p>
  </>
}

const groups = [...services, ...projects]
type ServiceGroup = typeof groups[number]
type Selection =
  | { kind: 'all' }
  | { kind: 'overview'; id: ServiceGroup['id'] }
  | { kind: 'request'; scenario: Scenario }
const all: Selection = { kind: 'all' }

function selectedGroup(selection: Selection) {
  if (selection.kind === 'overview') return groups.find(group => group.id === selection.id)
  if (selection.kind === 'request') return groups.find(group => group.requests.some(request => request === selection.scenario))
}

function selectedProject(group: ServiceGroup | undefined) {
  return projects.find(project => project.id === group?.id)?.id ?? null
}

function projectFromLocation() {
  const value = new URLSearchParams(location.search).get('project')
  return projects.find(project => project.id === value) ?? null
}

function ServiceMenu({ selection, choose, expanded, setExpanded }: {
  selection: Selection
  choose: (selection: Selection) => void
  expanded: ServiceGroup['id'] | null
  setExpanded: (id: ServiceGroup['id'] | null) => void
}) {
  function rows(items: readonly ServiceGroup[]) {
    return items.map(service => {
      const open = expanded === service.id
      const selected = selection.kind === 'overview' && selection.id === service.id
      const child = selection.kind === 'request' && service.requests.some(request => request === selection.scenario)
        ? selection.scenario : null
      const description = child ? `map-selection-${service.id}` : undefined
      return <li key={service.id} data-service={service.id}>
        <div className="map-menu-row" data-request-selected={Boolean(child)}>
          <button className="map-service-name" type="button" aria-pressed={selected} aria-describedby={description}
            onClick={() => { setExpanded(service.id); choose({ kind: 'overview', id: service.id }) }}>
            <span className="map-service-color" aria-hidden="true" />{service.name}
          </button>
          {child && <span hidden id={description}>선택한 요청 · {requestName(child)}</span>}
          <button className="map-service-toggle" type="button" aria-label={`${service.name} 요청`} aria-expanded={open}
            aria-controls={`map-requests-${service.id}`} onClick={() => setExpanded(open ? null : service.id)}>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </div>
        <ul className="map-menu-requests" id={`map-requests-${service.id}`} hidden={!open}>
          {service.requests.map(request => <li key={request}>
            <button type="button" aria-pressed={selection.kind === 'request' && request === selection.scenario}
              onClick={() => choose({ kind: 'request', scenario: request })}>
              <span>{requestName(request)}</span><small>{request in requests ? '실측' : '모의'}</small>
            </button>
          </li>)}
        </ul>
      </li>
    })
  }
  return <nav className="map-menu map-glass" aria-label="서버 지도 탐색">
    <h2 id="map-live-heading">운영 서비스</h2>
    <ul className="map-menu-services" aria-labelledby="map-live-heading">
      <li className="map-menu-all">
        <button type="button" aria-pressed={selection.kind === 'all'} onClick={() => { setExpanded(null); choose(all) }}>
          <LayoutGrid size={16} aria-hidden="true" />전체 지도
        </button>
      </li>
      {rows(services)}
    </ul>
    <h2 id="map-archive-heading">과거 프로젝트</h2>
    <ul className="map-menu-services" aria-labelledby="map-archive-heading">{rows(projects)}</ul>
  </nav>
}

export function ServerMap() {
  const [selection, setSelection] = useState<Selection>(() => {
    const entry = projectFromLocation()
    return entry ? { kind: 'request', scenario: entry.requests[0] } : all
  })
  const [expanded, setExpanded] = useState<ServiceGroup['id'] | null>(() => projectFromLocation()?.id ?? null)
  const scenario = selection.kind === 'request' ? selection.scenario : null
  const service = selectedGroup(selection)
  const project = selectedProject(service)
  const overview = selection.kind === 'overview' && service ? 'nodes' in service ? service.nodes : 'project' : undefined
  const plan = useMemo(() => scenario ? makePlan(scenario) : null, [scenario])
  const route = plan?.route ?? emptyRoute
  const [reading, setReading] = useState<Observation | null>(null)
  const [pending, setPending] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [hasStarted, setHasStarted] = useState(false)
  const [stage, setStage] = useState(0)
  const [speedIndex, setSpeedIndex] = useState(0)
  const position = useRef(0)
  const draw = useRef<((position: number) => void) | null>(null)
  const inflight = useRef<AbortController | null>(null)
  const revision = useRef(0)
  const end = route.length

  useEffect(() => () => inflight.current?.abort(), [])
  useEffect(() => {
    if (!playing || !end) return
    const currentRevision = revision.current
    let frame: number
    let last: number | undefined
    function tick(now: number) {
      if (currentRevision !== revision.current) return
      const previous = Math.floor(position.current)
      const duration = previous === end - 1 ? 1200 : 760
      position.current = Math.min(end, position.current + Math.min(64, now - (last ?? now)) * speeds[speedIndex] / duration)
      last = now
      const next = Math.floor(position.current)
      if (next !== previous) setStage(next)
      draw.current?.(position.current)
      if (next === end) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [end, playing, speedIndex])

  function seek(step: number) {
    position.current = step
    setStage(step)
    setHasStarted(step > 0)
    draw.current?.(step)
  }

  const resetSelection = useCallback((next: Selection) => {
    revision.current++
    inflight.current?.abort()
    inflight.current = null
    setPending(false)
    setPlaying(false)
    position.current = 0
    draw.current?.(0)
    setStage(0)
    setHasStarted(false)
    setReading(null)
    setSelection(next)
  }, [setPlaying])

  useEffect(() => {
    function restore(event?: PopStateEvent) {
      const entry = projectFromLocation()
      const url = new URL(location.href)
      if (!entry && url.searchParams.has('project')) {
        url.searchParams.delete('project')
        history.replaceState(history.state, '', url)
      }
      setExpanded(entry?.id ?? null)
      resetSelection(!entry ? all : event?.state?.serverMapOverview
        ? { kind: 'overview', id: entry.id }
        : { kind: 'request', scenario: entry.requests[0] })
    }
    if (!projectFromLocation() && new URLSearchParams(location.search).has('project')) restore()
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [resetSelection])

  function choose(next: Selection) {
    if (next === selection || (next.kind === 'overview' && selection.kind === 'overview' && next.id === selection.id)
      || (next.kind === 'request' && next.scenario === scenario)) return
    const nextProject = selectedProject(selectedGroup(next))
    if (nextProject !== project) {
      const url = new URL(location.href)
      if (nextProject) url.searchParams.set('project', nextProject)
      else url.searchParams.delete('project')
      history.pushState(nextProject && next.kind === 'overview' ? { serverMapOverview: true } : null, '', url)
    }
    resetSelection(next)
  }

  function replay() {
    if (playing) {
      setPlaying(false)
    } else {
      if (stage === end) seek(0)
      setHasStarted(true)
      setPlaying(true)
    }
  }

  async function sendRequest() {
    if (!plan?.service || inflight.current) return
    const controller = new AbortController()
    inflight.current = controller
    setPending(true)
    setReading(null)
    seek(0)
    setHasStarted(true)
    setPlaying(true)
    try {
      const result = await measure(plan.service, controller.signal)
      if (inflight.current === controller && result) setReading(result)
    } finally {
      if (inflight.current === controller) {
        inflight.current = null
        if (!controller.signal.aborted) setPending(false)
      }
    }
  }

  const step = route[stage] ?? 'response'
  const browserDirect = plan?.service && usesBrowser(plan.service)
  const actionLabel = pending ? '측정 중' : reading?.outcome === 'ok' ? '다시 보내기' : reading ? '재시도' : '실측 보내기'
  const replayLabel = playing ? '일시정지' : hasStarted && stage !== end ? '계속 재생' : plan?.service ? '경로 재생' : '모의 재생'

  return <main id="main" tabIndex={-1} className="server-map-page">
    <div className="map-scene">
      <header className="server-map-header">
        <div className="map-heading">
          <Layers3 size={24} aria-hidden="true" />
          <h1>서버 지도 <span>youngwon.me</span></h1>
        </div>
        <div className="map-header-actions">
          <a className="map-breadcrumb" href="/#lab"><ArrowLeft size={15} aria-hidden="true" /> DevHub 실험실</a>
          <Starter selectedScope={scopeForSelection(service?.id ?? null, scenario)} />
        </div>
      </header>
      <div className="map-space" data-service={service?.id}>
        <ServiceMenu selection={selection} choose={choose} expanded={expanded} setExpanded={setExpanded} />
        <section className="map-workspace" aria-label="서버 지도와 재생">
          <div className="map-legend">
            <span>{overview ? '구성 경로' : plan && !plan.service ? '모의 경로' : '설명용 경로'}</span>
            {!project && <span>정기 백업</span>}
          </div>
          <RouteDiagram key={project ?? 'live'} route={route} step={stage} positionRef={position} drawRef={draw}
            project={project} overview={overview} secondEntrant={plan?.secondEntrant} />
          <div className="map-console map-glass" id="request-flow">
            {plan && scenario ? <>
              <div className="map-console-main">
                <div className="map-trace-heading">
                  <h2>{requestName(scenario)}</h2>
                  <span className="map-kind">{project ? '과거 사례 · 로컬 모의' : plan.service ? browserDirect ? '브라우저 직접' : 'DevHub 중계' : '모의 경로'}</span>
                </div>
                <div className="map-actions" role="group" aria-label="요청과 재생 제어">
                  <button type="button" className="map-tool" aria-label="처음으로" title="처음으로" onClick={() => { setPlaying(false); seek(0) }}>
                    <RotateCcw size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="map-tool map-mono" aria-label={`재생 속도 ${speeds[speedIndex]}배, 변경`}
                    title="재생 속도 변경" onClick={() => setSpeedIndex((speedIndex + 1) % speeds.length)}>{speeds[speedIndex]}×</button>
                  <button type="button" className={plan.service ? 'map-tool map-play' : 'map-primary map-play'} onClick={replay}>
                    {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}{replayLabel}
                  </button>
                  {plan.service && <button type="button" className="map-primary" onClick={sendRequest} aria-disabled={pending}>
                    <Send size={16} aria-hidden="true" />{actionLabel}
                  </button>}
                </div>
              </div>
              <div className="map-current">
                <select aria-label="요청 단계" value={stage} onChange={event => { setPlaying(false); seek(Number(event.target.value)) }}>
                  {route.map((id, index) => <option key={id} value={index}>{stepNames[id]}</option>)}
                  <option value={end}>{route[0] === 'browser' ? '브라우저에 응답' : `${nodes[route[0]].name}에게 응답`}</option>
                </select>
                <p role={stage === end && plan.outcomes ? 'status' : undefined}>{plan.explanation[step]}</p>
              </div>
              {plan.service ? <div className="map-result" role="status">
                {reading ? <Outcome reading={reading} /> : pending ? <p>공개 응답을 확인하는 중입니다.</p> : <code>{plan.endpoint}</code>}
              </div> : <>
                {plan.outcomes && <ul className="map-comparison" aria-label="예시 성공과 거절" data-complete={stage === end}>
                  <li>{plan.outcomes[0]}</li><li>{plan.outcomes[1]}</li>
                </ul>}
                {stage === end && plan.exampleStatus && <p className="map-result" role="status">
                  예시 응답 · <strong className="map-mono">{plan.exampleStatus}</strong>
                </p>}
                {plan.source && <a className="map-source" href={plan.source}>공개 설계 문서 <ArrowUpRight size={12} aria-hidden="true" /></a>}
              </>}
            </> : overview && service ? <div className="map-overview">
              <h2>{service.name} 개요</h2>
              <p>장치를 눌러 역할을 보거나, 요청을 선택해 경로를 따라가세요.</p>
            </div> : <p className="map-console-empty">서비스를 선택하거나, 지도에서 장치를 눌러 역할을 보세요.</p>}
          </div>
        </section>
      </div>
    </div>
  </main>
}
