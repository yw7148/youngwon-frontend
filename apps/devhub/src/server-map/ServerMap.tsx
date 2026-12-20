import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, LayoutGrid, Layers3, Pause, Play, RotateCcw, RotateCw, Send } from 'lucide-react'
import { DeviceDialog } from './DeviceDialog'
import { RouteDiagram } from './RouteDiagram'
import { measure, requests, usesBrowser } from './measurement'
import type { Observation } from './measurement'
import { makePlan, requestName, services, stepNames } from './scenarios'
import type { Scenario } from './scenarios'
import { nodes } from './topology'
import type { NodeId } from './topology'
import { projects } from './archives'
import { ContractPlayground } from './ContractPlayground'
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
type Playback = { mode: 'waiting' | 'auto' | 'step'; key: number } | 'finished' | null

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
  return <nav className="map-menu" aria-label="서버 지도 탐색">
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
  const [playback, setPlayback] = useState<Playback>(() => scenario ? { mode: 'waiting', key: 0 } : null)
  const [stage, setStage] = useState(0)
  const [selectedNode, setSelectedNode] = useState<NodeId | null>(null)
  const [speedIndex, setSpeedIndex] = useState(0)
  const position = useRef(1)
  const playbackKey = useRef(0)
  const deviceTrigger = useRef<SVGGElement | null>(null)
  const tracePanel = useRef<HTMLElement>(null)
  const draw = useRef<((position: number) => void) | null>(null)
  const inflight = useRef<AbortController | null>(null)
  const end = route.length
  const playing = playback !== null && playback !== 'finished'

  useEffect(() => () => inflight.current?.abort(), [])
  useEffect(() => {
    if (!playing || playback.mode !== 'waiting') return
    const diagram = tracePanel.current?.querySelector('.map-trace-diagram')
    if (!diagram) return

    // Only a new request arms this observer. Manual controls invalidate its key.
    const { key } = playback
    let visible = false
    function start() {
      if (!visible || document.hidden || key !== playbackKey.current) return
      const nextKey = ++playbackKey.current
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setStage(end)
        setPlayback('finished')
      } else {
        position.current = 0
        setPlayback({ mode: 'auto', key: nextKey })
      }
    }
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].intersectionRatio >= 0.5
      start()
    }, { threshold: 0.5 })
    observer.observe(diagram)
    document.addEventListener('visibilitychange', start)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', start)
    }
  }, [end, playback, playing])

  useEffect(() => {
    if (!playing || playback.mode === 'waiting' || !end) return
    const { mode, key } = playback
    let frame: number
    let last: number | undefined
    const duration = stage === end ? 1600 : stage === 0 ? 680 : 980
    function tick(now: number) {
      if (key !== playbackKey.current) return
      position.current = Math.min(1, position.current + Math.min(64, now - (last ?? now)) * speeds[speedIndex] / duration)
      last = now
      draw.current?.(position.current)
      if (position.current < 1) frame = requestAnimationFrame(tick)
      else if (mode === 'auto' && stage < end) {
        position.current = 0
        setStage(stage + 1)
      } else setPlayback(stage === end ? 'finished' : null)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [end, playback, playing, speedIndex, stage])

  function pausePlayback() {
    if (!playing) return
    playbackKey.current++
    setPlayback(null)
  }

  function seek(next: number) {
    playbackKey.current++
    setPlayback(next === end ? 'finished' : null)
    position.current = 1
    setStage(next)
    draw.current?.(1)
  }

  function play(mode: 'auto' | 'step', next = stage, restart = true) {
    if (restart || position.current >= 1) position.current = 0
    if (next === stage) draw.current?.(position.current)
    setStage(next)
    setPlayback({ mode, key: ++playbackKey.current })
  }

  function selectDevice(id: NodeId, trigger: SVGGElement) {
    pausePlayback()
    trigger.focus({ preventScroll: true })
    deviceTrigger.current = trigger
    setSelectedNode(id)
  }

  function closeDevice() {
    setSelectedNode(null)
    deviceTrigger.current?.focus({ preventScroll: true })
  }

  const resetSelection = useCallback((next: Selection) => {
    inflight.current?.abort()
    inflight.current = null
    const key = ++playbackKey.current
    setPending(false)
    setPlayback(next.kind === 'request' ? { mode: 'waiting', key } : null)
    position.current = 1
    setStage(0)
    setSelectedNode(null)
    setReading(null)
    setSelection(next)
  }, [setPlayback, setSelectedNode])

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

  function togglePlayback() {
    if (playing) pausePlayback()
    else if (playback === 'finished') play('auto', 0)
    else play('auto', stage, false)
  }

  useEffect(() => {
    if (!scenario || !matchMedia('(max-width: 700px)').matches) return
    tracePanel.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [scenario])

  async function sendRequest() {
    if (!plan?.service || inflight.current) return
    const controller = new AbortController()
    inflight.current = controller
    setPending(true)
    setReading(null)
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
  const response = stage === end && end > 0
  const originName = route[0] ? nodes[route[0]].name : ''
  const originNames = plan?.secondEntrant ? `${originName} · ${nodes[plan.secondEntrant].name}` : originName
  const currentHop = response
    ? `${route[0] === 'browser' ? '브라우저로' : `${originName}에게`} 돌아오는 경로`
    : stage > 0 ? `${stage === 1 ? originNames : nodes[route[stage - 1]].name} → ${nodes[route[stage]].name}` : originNames
  const recipient = route[0] === 'browser' ? '브라우저에 응답' : route[0] ? `${nodes[route[0]].name}에게 응답` : ''
  const map = <RouteDiagram key={project ?? 'live'} route={route} step={stage} positionRef={position} drawRef={draw}
    project={project} overview={overview} secondEntrant={plan?.secondEntrant} selected={selectedNode} select={selectDevice} />

  return <main id="main" tabIndex={-1} className="server-map-page">
      <header className="server-map-header">
        <div className="map-heading">
          <Layers3 size={24} aria-hidden="true" />
          <h1>서버 지도 <span>youngwon.me</span></h1>
        </div>
        <div className="map-header-actions">
          <a className="map-breadcrumb" href="/#lab"><ArrowLeft size={15} aria-hidden="true" /> DevHub 실험실</a>
          <ContractPlayground onOpen={pausePlayback} />
          {!scenario && <Starter selectedScope={scopeForSelection(service?.id ?? null, null)} onOpen={pausePlayback} />}
        </div>
      </header>
      <div className="map-space" data-service={service?.id}>
        <ServiceMenu selection={selection} choose={choose} expanded={expanded} setExpanded={setExpanded} />
        <section className="map-workspace" aria-label="서버 지도와 재생">
          {plan && scenario ? <>
            <section ref={tracePanel} className="map-trace" aria-labelledby="map-trace-title" data-stage={stage}>
              <header className="map-trace-heading">
                <div>
                  <h2 id="map-trace-title">{requestName(scenario)}</h2>
                  <span className="map-kind">{project ? '과거 사례 · 모의' : plan.service ? '공개 API · 설명 경로' : '운영 사례 · 모의'}</span>
                </div>
                <div className="map-header-actions">
                  <Starter selectedScope={scopeForSelection(service?.id ?? null, scenario)} onOpen={pausePlayback} />
                </div>
              </header>
              <div className="map-current" aria-live="polite" aria-atomic="true">
                <div className="map-step-heading">
                  <span className="map-step-count map-mono" aria-label={`전체 ${end + 1}단계 중 ${stage + 1}단계`}>{stage + 1} / {end + 1}</span>
                  <strong><span>{response ? '응답' : stage > 0 ? '전달' : '출발'}</span> {currentHop}</strong>
                </div>
                <p role={response && plan.outcomes ? 'status' : undefined}>{plan.stepExplanation[step]}</p>
              </div>
              {map}
              <div className="map-actions" role="group" aria-label="요청과 재생 제어">
                <button type="button" disabled={stage === 0} onClick={() => seek(stage - 1)}><ArrowLeft size={15} aria-hidden="true" />이전</button>
                <button type="button" className="map-play" onClick={togglePlayback}>
                  {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                  {playing ? '일시정지' : playback === 'finished' ? '다시 보기' : '자동 재생'}
                </button>
                <button type="button" className="map-primary" disabled={response} onClick={() => play('step', stage + 1)}>다음<ArrowRight size={15} aria-hidden="true" /></button>
              </div>
              <details className="map-step-options">
                <summary>재생 옵션</summary>
                <div className="map-option-controls">
                  <button type="button" aria-label="처음으로" onClick={() => seek(0)}><RotateCcw size={15} aria-hidden="true" />처음</button>
                  <button type="button" aria-label="현재 단계 다시 재생" onClick={() => play('step')}><RotateCw size={15} aria-hidden="true" />단계 재생</button>
                  <select aria-label="요청 단계" value={stage} onChange={event => seek(Number(event.target.value))}>
                    {route.map((id, index) => <option key={id + index} value={index}>{stepNames[id]}</option>)}
                    <option value={end}>{recipient}</option>
                  </select>
                  <button type="button" className="map-speed map-mono" aria-label={`재생 속도 ${speeds[speedIndex]}배, 변경`}
                    onClick={() => setSpeedIndex((speedIndex + 1) % speeds.length)}>{speeds[speedIndex]}×</button>
                </div>
              </details>
            </section>
            {plan.service ? <section className="map-console" aria-labelledby="map-measure-title">
              <div className="map-console-main">
                <h3 id="map-measure-title">공개 API 실측</h3>
                <div className="map-actions">
                  <button type="button" className="map-measure-button" onClick={sendRequest} aria-disabled={pending}>
                    <Send size={16} aria-hidden="true" />{actionLabel}
                  </button>
                </div>
              </div>
              <p className="map-measure-note">{browserDirect ? '브라우저 직접' : 'DevHub 중계'} · 응답 헤더까지 측정합니다. 내부 구간은 설명용입니다.</p>
              <div className="map-result" role="status">
                {reading ? <Outcome reading={reading} /> : pending ? <p>공개 응답을 확인하는 중입니다.</p> : <code>{plan.endpoint}</code>}
              </div>
            </section> : <div className="map-console">
              <p className="map-measure-note">실제 요청 없이 재생합니다.</p>
              {plan.outcomes && <ul className="map-comparison" aria-label="예시 성공과 거절" data-complete={response}>
                <li>{plan.outcomes[0]}</li><li>{plan.outcomes[1]}</li>
              </ul>}
              {response && plan.exampleStatus && <p className="map-result" role="status">
                예시 응답 · <strong className="map-mono">{plan.exampleStatus}</strong>
              </p>}
              {plan.source && <a className="map-source" href={plan.source}>공개 설계 문서 <ArrowUpRight size={12} aria-hidden="true" /></a>}
            </div>}
          </> : <>
            <div className="map-overview-header">
              <h2>{overview && service ? `${service.name} 개요` : '전체 지도'}</h2>
              <div className="map-legend">
                <span>연결</span>
                {!project && <span>정기 백업</span>}
              </div>
            </div>
            {map}
            <p className="map-overview-help">장치를 누르면 역할을 볼 수 있어요.</p>
          </>}
          {selectedNode && <DeviceDialog id={selectedNode} plan={plan} step={stage} close={closeDevice} />}
        </section>
      </div>
  </main>
}
