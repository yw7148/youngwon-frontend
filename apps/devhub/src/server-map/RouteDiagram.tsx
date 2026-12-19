import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { MapModels } from './MapModels'
import { desktop, edges, mobile, nodes, projectMaps } from './topology'
import type { NodeId } from './topology'
import type { Project } from './archives'

type Point = [number, number]
type Layout = Partial<Record<NodeId, Point>>
type Wire = { from: NodeId; to: NodeId; points: Point[]; kind?: string }
type Edge = { from: NodeId; to: NodeId; desktop?: Point[]; mobile?: Point[]; kind?: string }
const edgeKey = (from: NodeId, to: NodeId) => from + '/' + to
const connectionKey = (from: NodeId, to: NodeId) => from < to ? edgeKey(from, to) : edgeKey(to, from)

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const change = () => setMatches(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [query])
  return matches
}

function traceLayout(route: NodeId[], compact: boolean, rival?: NodeId): Layout {
  const ids = [...new Set(route)]
  const layout: Layout = {}
  for (const [index, id] of ids.entries()) {
    if (!compact) layout[id] = [100 + index * 700 / Math.max(1, ids.length - 1), rival && index === 0 ? 55 : 81]
    else if (index < 3) layout[id] = [66 + index * 134, 54]
    else layout[id] = [334 - (index - 3) * 134, 153]
  }
  if (rival) layout[rival] = compact ? [66, 153] : [100, 143]
  return layout
}

function tracePoints(from: Point, to: Point, compact: boolean): Point[] {
  if (!compact || from[0] !== to[0]) return [from, to]
  const side = from[0] > 200 ? 389 : 11
  return [from, [side, from[1]], [side, to[1]], to]
}

function directionArrow(points: Point[], reverse: boolean) {
  const lengths = points.slice(1).map(([x, y], index) => Math.hypot(x - points[index][0], y - points[index][1]))
  const index = lengths.indexOf(Math.max(...lengths))
  const [x1, y1] = points[index]
  const [x2, y2] = points[index + 1]
  return `translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI + (reverse ? 180 : 0)})`
}

export function RouteDiagram({ route, step, positionRef, drawRef, project, overview, secondEntrant, selected, select }: {
  route: NodeId[]
  step: number
  positionRef: RefObject<number>
  drawRef: RefObject<((position: number) => void) | null>
  project: Project | null
  overview?: readonly NodeId[] | 'project'
  secondEntrant?: NodeId
  selected: NodeId | null
  select: (node: NodeId, trigger: SVGGElement) => void
}) {
  const compact = useMedia('(max-width: 700px)')
  const quiet = useMedia('(prefers-reduced-motion: reduce)')
  const tracing = route.length > 0
  const returning = tracing && step === route.length
  const diagram = project ? projectMaps[project] : { desktop, mobile, edges }
  const layout = tracing ? traceLayout(route, compact, secondEntrant) : compact ? diagram.mobile : diagram.desktop
  const revealed = route.slice(0, step + 1)
  const deviceIds = tracing
    ? [...new Set(secondEntrant ? [...revealed, secondEntrant] : revealed)]
    : Object.keys(layout) as NodeId[]
  const highlighted = overview === 'project' ? deviceIds : overview ?? revealed
  const current = returning ? route[0] : route[step]
  const hops = revealed.slice(1).map((to, index) => ({ from: revealed[index], to }))
  const rivalHop = secondEntrant && revealed.length > 1 ? { from: secondEntrant, to: revealed[1] } : null
  const routeEdges: Edge[] = rivalHop ? [...hops, rivalHop] : hops
  const direction = new Map((returning ? hops : routeEdges).map(hop => [connectionKey(hop.from, hop.to), hop]))
  const wires = new Map<string, Wire>()
  for (const edge of tracing ? routeEdges : diagram.edges) {
    const from = layout[edge.from]
    const to = layout[edge.to]
    if (!from || !to) continue
    const key = connectionKey(edge.from, edge.to)
    if (wires.has(key)) continue
    const bends = compact ? edge.mobile : edge.desktop
    wires.set(key, {
      from: edge.from, to: edge.to,
      points: tracing ? tracePoints(from, to, compact) : [from, ...(bends ?? []), to],
      kind: edge.kind,
    })
  }

  const pathRefs = useRef(new Map<string, SVGPathElement>())
  const dot = useRef<SVGGElement>(null)
  const rival = useRef<SVGGElement>(null)
  useImperativeHandle(drawRef, () => {
    const segments = (returning ? route.slice(1).map((from, index) => ({ from, to: route[index] })).reverse()
      : step > 0 ? [{ from: route[step - 1], to: route[step] }] : [])
      .flatMap(({ from, to }) => {
        const path = pathRefs.current.get(connectionKey(from, to))
        return path ? [{ path, length: path.getTotalLength(), reverse: path.dataset.source !== from }] : []
      })
    const rivalPath = secondEntrant && step === 1 ? pathRefs.current.get(connectionKey(secondEntrant, route[1])) : undefined
    const total = segments.reduce((sum, segment) => sum + segment.length, 0)
    function draw(progress: number) {
      if (!dot.current) return
      const visible = tracing && !quiet && progress < 1
      dot.current.setAttribute('visibility', visible ? 'visible' : 'hidden')
      if (rival.current) {
        const contest = visible && secondEntrant && (rivalPath || step === 2)
        rival.current.setAttribute('visibility', contest ? 'visible' : 'hidden')
        if (contest) {
          const path = rivalPath ?? segments[0]?.path
          if (path) {
            const point = path.getPointAtLength(path.getTotalLength() * Math.max(0, progress - .12))
            rival.current.setAttribute('transform', `translate(${point.x} ${point.y + 8}) scale(.72)`)
          }
        }
      }
      if (!visible) return
      const origin = layout[route[0]]
      let x = origin?.[0] ?? 0
      let y = origin?.[1] ?? 0
      let travelled = progress * total
      for (const segment of segments) {
        if (travelled > segment.length) {
          travelled -= segment.length
          continue
        }
        const point = segment.path.getPointAtLength(segment.reverse ? segment.length - travelled : travelled)
        x = point.x
        y = point.y
        break
      }
      dot.current.setAttribute('transform', `translate(${x} ${y}) scale(${compact ? '.74' : '1'})`)
    }
    draw(positionRef.current)
    return draw
  })

  const zones = project ? [
    compact
      ? { label: project === 'danjine' ? '단지네 · 기능 지도' : '콘서트 예약 · 실습', x: 6, y: 6, w: 388, h: 225, color: 'oci' }
      : { label: project === 'danjine' ? '단지네 · 기능 지도' : '콘서트 예약 · 실습', x: 14, y: 8, w: 770, h: 322, color: 'oci' },
  ] : compact
    ? [
        { label: 'VERCEL · 공개 웹', x: 10, y: 78, w: 380, h: 85, color: 'web' },
        { label: '홈 · k3s', x: 10, y: 172, w: 380, h: 82, color: 'home' },
        { label: 'OCI · k3s', x: 10, y: 267, w: 380, h: 169, color: 'oci', labelX: 32 },
      ]
    : [
        { label: 'VERCEL · 공개 웹', x: 193, y: 13, w: 937, h: 146, color: 'web' },
        { label: '홈 서버 · k3s', x: 491, y: 174, w: 639, h: 133, color: 'home' },
        { label: 'OCI · Oracle Cloud · k3s', x: 331, y: 352, w: 799, h: 138, color: 'oci', labelX: 471 },
      ]
  const viewBox = tracing
    ? compact ? `0 0 400 ${route.length > 3 || secondEntrant ? 224 : 123}` : `0 0 900 ${secondEntrant ? 202 : 157}`
    : project ? compact ? '0 0 400 237' : '0 0 800 337' : compact ? '0 0 400 442' : '0 0 1150 495'

  return <svg className={`server-map-diagram${tracing ? ' map-trace-diagram' : ''}`} viewBox={viewBox} role="group" aria-label="서버 구성">
    {!tracing && zones.map(({ label, x, y, w, h, color, labelX }) => <g aria-hidden="true" key={color}>
      <rect x={x} y={y} width={w} height={h} rx={compact ? 13 : 20} className={`map-zone map-zone-${color}`} />
      <text x={labelX ?? (project ? compact ? 128 : 199 : x + (compact ? 12 : 23))} y={y + (compact ? 18 : 25)} className="map-region">{label}</text>
    </g>)}
    <g aria-hidden="true">
      {[...wires].map(([key, { from, to, points, kind }]) => {
        const hop = direction.get(key)
        const reverse = hop ? (hop.from === from) === returning : false
        const active = tracing || highlighted.includes(from) && highlighted.includes(to)
        const emphasis = tracing && (returning ? Boolean(hop) : hop?.to === current)
        return <g key={key}>
          <path data-edge={edgeKey(from, to)} data-source={from}
            data-direction={tracing ? returning && hop ? 'response' : 'request' : undefined}
            data-toward={tracing ? reverse ? from : to : undefined}
            ref={el => { if (el) pathRefs.current.set(key, el); else pathRefs.current.delete(key) }}
            className={`map-wire${kind ? ' map-wire-' + kind : ''}${active ? ' map-wire-active' : highlighted.length ? ' map-wire-dim' : ''}${emphasis ? ' map-wire-current' : ''}`}
            d={'M' + points.map(point => point.join(' ')).join(' L')} />
          {tracing && <path className={`map-flow-arrow${emphasis ? ' map-flow-current' : ''}`}
            transform={directionArrow(points, reverse)} d="M-4-4 5 0-4 4Z" />}
        </g>
      })}
    </g>
    {deviceIds.map(id => {
      const device = nodes[id]
      const point = layout[id]
      if (!point) return null
      const [x, y] = point
      const name = compact && !tracing && 'short' in device ? device.short : device.name
      const wrap = tracing && name.length > (compact ? 13 : 15) ? name.lastIndexOf(' ') : -1
      const outcome = secondEntrant && step >= 2
        ? id === secondEntrant ? '× 거절' : id === route[0] ? step === 2 ? '✓ 잠금 확보' : '✓ 선점' : null
        : null
      return <g key={id} data-node={id} role="button" tabIndex={0}
        className={`map-device${highlighted.includes(id) || id === secondEntrant ? ' map-device-route' : highlighted.length ? ' map-device-dim' : ''}`}
        aria-label={`${device.name} 역할 보기`} aria-haspopup="dialog"
        aria-describedby={outcome ? `map-outcome-${id}` : undefined}
        aria-controls={selected === id ? 'map-device-dialog' : undefined} transform={`translate(${x} ${y})`}
        onClick={event => select(id, event.currentTarget)}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            select(id, event.currentTarget)
          }
        }}>
        <rect className="map-device-hit" x={compact && !tracing ? -43 : -60} y={compact && !tracing ? -25 : -34}
          width={compact && !tracing ? 86 : 120} height={tracing ? 85 : compact ? 56 : 77} rx="8" />
        <g className="map-device-art" transform={compact && !tracing ? 'scale(.77)' : undefined} aria-hidden="true">
          {current === id && <rect className="map-device-ping" x="-30" y="-29" width="60" height="50" rx="12" />}
          <MapModels art={device.art} />
        </g>
        <text textAnchor="middle" y={compact && !tracing ? 25 : 36} aria-hidden="true">
          {wrap > 0 ? <>{name.slice(0, wrap)}<tspan x="0" dy="16">{name.slice(wrap + 1)}</tspan></> : name}
        </text>
        {outcome && <text id={`map-outcome-${id}`} className="map-race-result" data-race-result={id === secondEntrant ? 'rejected' : 'winner'}
          textAnchor="middle" y="54">{outcome}</text>}
      </g>
    })}
    {tracing && <g ref={dot} aria-hidden="true" visibility="hidden" className="map-packet" data-direction={returning ? 'response' : 'request'}>
      <circle r="12" className="map-packet-glow" /><circle r="6.5" strokeWidth="2.5" stroke="#fff" />
    </g>}
    {secondEntrant && <g ref={rival} aria-hidden="true" visibility="hidden" className="map-packet map-packet-rival">
      <circle r="10" className="map-packet-glow" /><circle r="6.5" strokeWidth="2.5" stroke="#fff" />
    </g>}
  </svg>
}
