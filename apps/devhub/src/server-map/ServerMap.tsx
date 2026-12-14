import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ChevronDown, Clock3, FlaskConical, Layers3, Pause, Play, RotateCcw, Send } from 'lucide-react'
import { RouteDiagram } from './RouteDiagram'
import { MapModels } from './MapModels'
import { measure, usesBrowser } from './measurement'
import type { Observation, Service } from './measurement'
import { examples, makePlan, services, stepNames } from './scenarios'
import type { Example, Scenario } from './scenarios'
import { nodes } from './topology'
import type { NodeId } from './topology'
import './server-map.css'

const speeds = [1, 2, 0.5]
const shortStepNames: Partial<Record<NodeId, string>> = {
  homeGateway: '홈 GW',
  portfolioGateway: 'OCI GW',
  portfolioApi: '프로젝트 API',
}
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

export function ServerMap() {
  const [scenario, setScenario] = useState<Scenario>('devhub')
  const plan = useMemo(() => makePlan(scenario), [scenario])
  const [reading, setReading] = useState<Observation | null>(null)
  const [pending, setPending] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [hasStarted, setHasStarted] = useState(false)
  const [stage, setStage] = useState(0)
  const [speedIndex, setSpeedIndex] = useState(0)
  const position = useRef(0)
  const draw = useRef<((position: number) => void) | null>(null)
  const tracePacket = useRef<HTMLSpanElement>(null)
  const inflight = useRef<AbortController | null>(null)
  const end = plan.route.length

  const paint = useCallback((progress: number) => {
    draw.current?.(progress)
    const packet = tracePacket.current
    if (!packet) return
    const returning = progress >= end - 1
    const offset = returning ? (end - progress) * (end - 1) : progress
    packet.style.left = `${(offset + 0.5) / (end + 1) * 100}%`
    packet.dataset.direction = returning ? 'response' : 'request'
    packet.hidden = progress === 0 || progress >= end
  }, [end])

  useEffect(() => () => inflight.current?.abort(), [])
  useEffect(() => {
    if (!playing) return
    let frame: number
    let last: number | undefined
    function tick(now: number) {
      const previous = Math.floor(position.current)
      const duration = previous === end - 1 ? 1200 : 760
      position.current = Math.min(end, position.current + Math.min(64, now - (last ?? now)) * speeds[speedIndex] / duration)
      last = now
      const next = Math.floor(position.current)
      if (next !== previous) setStage(next)
      paint(position.current)
      if (next === end) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [end, paint, playing, speedIndex])

  function seek(step: number) {
    position.current = step
    setStage(step)
    setHasStarted(step > 0)
    paint(step)
  }

  function choose(next: Scenario) {
    setPlaying(false)
    seek(0)
    setReading(null)
    setScenario(next)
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
    if (!plan.service || inflight.current) return
    const controller = new AbortController()
    inflight.current = controller
    setPending(true)
    setReading(null)
    seek(0)
    setHasStarted(true)
    setPlaying(true)
    try {
      const result = await measure(plan.service, controller.signal)
      if (result && !controller.signal.aborted) setReading(result)
    } finally {
      inflight.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  const step = plan.route[stage] ?? 'response'
  const browserDirect = plan.service && usesBrowser(plan.service)
  const actionLabel = pending ? '측정 중' : reading?.outcome === 'ok' ? '다시 보내기' : reading ? '재시도' : '요청 보내기'

  return <main id="main" tabIndex={-1} className="server-map-page">
    <header className="server-map-header">
      <a className="map-breadcrumb" href="/#lab"><ArrowLeft size={16} aria-hidden="true" /> DevHub 실험실</a>
      <div className="map-hero">
        <div>
          <h1><Layers3 size={37} aria-hidden="true" /><span>youngwon.me<span className="map-title-light">의 뒷면</span></span></h1>
          <p>DevHub, Portfolio, Blog의 공개 서비스에 요청을 보내고 서버 지도를 따라가 보세요.</p>
        </div>
        <a href="#request-flow" className="map-jump">요청 흐름 <ArrowDown size={15} aria-hidden="true" /></a>
      </div>
    </header>

    <section className="server-map-board" aria-label="서버 지도">
      <div className="map-board-top">
        <h2>서버 지도</h2>
        <div className="map-legend"><span>설명용 요청 경로</span><span>정기 백업</span></div>
      </div>
      <RouteDiagram route={plan.route} step={stage} positionRef={position} drawRef={draw} />
    </section>

    <section className="map-trace" id="request-flow" tabIndex={-1} aria-labelledby="map-trace-title">
      <div className="map-trace-top">
        <h2 id="map-trace-title">요청 흐름</h2>
        <div className="map-modes" role="group" aria-label="요청 모드">
          <button type="button" aria-pressed={Boolean(plan.service)} disabled={pending} onClick={() => { if (!plan.service) choose('devhub') }}>
            <Send size={15} aria-hidden="true" /> 실제 공개 요청
          </button>
          <button type="button" aria-pressed={!plan.service} disabled={pending} onClick={() => { if (plan.service) choose('blocked') }}>
            <FlaskConical size={16} aria-hidden="true" /> 모의 요청
          </button>
        </div>
      </div>
      {plan.service ? <fieldset className="map-services" aria-label="공개 서비스 선택" disabled={pending}>
        {(Object.keys(services) as Service[]).map(service => <label key={service}>
          <input type="radio" name="map-service" value={service} checked={scenario === service} onChange={() => choose(service)} />
          <span><b>{services[service].name}</b><small>{services[service].action}</small></span>
          <ArrowRight size={16} aria-hidden="true" />
        </label>)}
      </fieldset> : <label className="map-example">
        <span>모의 시나리오</span>
        <select value={scenario} onChange={event => choose(event.target.value as Example)}>
          {(Object.keys(examples) as Example[]).map(key => <option value={key} key={key}>{examples[key].name}</option>)}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </label>}
      <div className="map-trace-controls">
        {plan.service ? <p className="map-endpoint">
          <code>{plan.endpoint}</code>
          <span>{browserDirect ? '브라우저 직접 측정' : 'DevHub 중계에서 측정'}</span>
        </p> : <p className="map-endpoint">브라우저에서 예시 경로를 재생합니다.</p>}
        <div className="map-actions" role="group" aria-label="요청과 재생 제어">
          <button type="button" className="map-tool" aria-label="처음으로" title="처음으로" onClick={() => { setPlaying(false); seek(0) }}>
            <RotateCcw size={17} aria-hidden="true" />
          </button>
          <button type="button" className="map-tool map-mono" aria-label={`재생 속도 ${speeds[speedIndex]}배, 변경`}
            title="재생 속도 변경" onClick={() => setSpeedIndex((speedIndex + 1) % speeds.length)}>{speeds[speedIndex]}×</button>
          <button type="button" className="map-tool map-play" onClick={replay}>
            {playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
            {playing ? '일시정지' : !hasStarted || stage === end ? '경로 재생' : '계속 재생'}
          </button>
          {plan.service && <button type="button" className="map-send" onClick={sendRequest} disabled={pending}>
            <Send size={17} aria-hidden="true" />{actionLabel}
          </button>}
        </div>
      </div>
      <div className="map-timeline">
        <ol className="map-steps" aria-label="요청 단계">
          {[...plan.route, 'response' as const].map((id, index) => {
            const short = id === 'response' ? undefined : shortStepNames[id]
            return <li key={id}>
              <button type="button" aria-label={stepNames[id]} aria-current={stage === index ? 'step' : undefined}
                data-passed={stage > index} onClick={() => { setPlaying(false); seek(index) }}>
                <svg className="map-step-model" viewBox="-45 -53 90 83" aria-hidden="true">
                  <MapModels art={nodes[id === 'response' ? 'browser' : id].art} />
                </svg>
                <span className="map-step-dot" aria-hidden="true" />
                {short ? <><span className="map-step-wide">{stepNames[id]}</span><span className="map-step-short">{short}</span></> : stepNames[id]}
              </button>
            </li>
          })}
        </ol>
        <span className="map-trace-packet" ref={tracePacket} hidden aria-hidden="true" />
      </div>
      <div className="map-step-detail">
        <b>{stepNames[step]}</b><p>{plan.explanation[step]}</p>
        <span className="map-step-class">{plan.service ? '설명용 단계' : '모의 단계'}</span>
      </div>
      {plan.service ? <>
        <div className="map-result" role="status">
          {reading ? <Outcome reading={reading} /> :
            <p><Clock3 size={16} aria-hidden="true" />{pending ? '공개 주소의 응답을 확인하고 있어요.' : '요청을 보내면 공개 응답의 상태, 소요 시간, 확인 시각이 표시됩니다.'}</p>}
        </div>
        <p className="map-limits">공개 주소까지를 한 구간으로 측정합니다. 서버별 경유 여부와 처리 시간은 관측 범위 밖입니다.</p>
      </> : stage === end && <div className="map-result"><p><FlaskConical size={16} aria-hidden="true" /> 예시 응답 · <strong className="map-mono">{plan.exampleStatus}</strong></p></div>}
    </section>
  </main>
}
