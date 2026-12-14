import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import { MapModels } from './MapModels'
import { desktop, edges, mobile, nodes, projectMaps } from './topology'
import type { NodeId } from './topology'
import type { Project } from './archives'

const responsiveMap = '(max-width: 700px)'
const reducedMotion = '(prefers-reduced-motion: reduce)'
const edgeKey = (from: NodeId, to: NodeId) => from + '/' + to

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

export function RouteDiagram({ route, step, positionRef, drawRef, project, overview, secondEntrant }: {
  route: NodeId[]
  step: number
  positionRef: RefObject<number>
  drawRef: RefObject<((position: number) => void) | null>
  project: Project | null
  overview?: readonly NodeId[] | 'project'
  secondEntrant?: NodeId
}) {
  const compact = useMedia(responsiveMap)
  const quiet = useMedia(reducedMotion)
  const diagram = project ? projectMaps[project] : { desktop, mobile, edges }
  const layout = compact ? diagram.mobile : diagram.desktop
  const deviceIds = Object.keys(layout) as NodeId[]
  const highlighted = overview === 'project' ? deviceIds : overview ?? route
  const [selected, select] = useState<NodeId | null>(null)
  const pathRefs = useRef(new Map<string, SVGPathElement>())
  const nodeRefs = useRef(new Map<NodeId, SVGGElement>())
  const dot = useRef<SVGGElement>(null)
  const rival = useRef<SVGGElement>(null)
  useImperativeHandle(drawRef, () => {
    const paths = route.slice(1).map((to, index) => pathRefs.current.get(edgeKey(route[index], to)))
    const segments = paths.flatMap(path => path ? [{ path, length: path.getTotalLength() }] : [])
    const totalLength = segments.reduce((sum, segment) => sum + segment.length, 0)
    const rivalEntrance = secondEntrant ? pathRefs.current.get(edgeKey(secondEntrant, route[1])) : undefined
    function draw(current: number) {
      const packet = dot.current
      if (!packet) return
      const index = Math.floor(current)
      const returning = index === route.length - 1
      const hidden = quiet || current === 0 || index >= route.length || segments.length !== paths.length
      packet.setAttribute('visibility', hidden ? 'hidden' : 'visible')
      const rivalPacket = rival.current
      if (rivalPacket && rivalEntrance) {
        const rivalPath = index === 0 ? rivalEntrance : segments[1]?.path
        const rivalVisible = !hidden && index < 3 && rivalPath
        rivalPacket.setAttribute('visibility', rivalVisible ? 'visible' : 'hidden')
        if (rivalVisible) {
          const offset = Math.max(0, Math.min(current - index - .18, 1))
          const point = rivalPath.getPointAtLength(rivalPath.getTotalLength() * (index === 2 ? 1 : offset))
          rivalPacket.setAttribute('transform', `translate(${point.x} ${point.y + (index > 0 ? 7 : 0)}) scale(${compact ? '.78' : '1'})`)
        }
      }
      if (hidden) return
      const progress = current - index
      let segment = segments[index]
      let distance = 0
      if (returning) {
        distance = totalLength * (1 - progress)
        for (const candidate of segments) {
          segment = candidate
          if (distance <= segment.length) break
          distance -= segment.length
        }
      } else {
        distance = segment.length * progress
      }
      const point = segment.path.getPointAtLength(distance)
      packet.dataset.direction = returning ? 'response' : 'request'
      packet.setAttribute('transform', `translate(${point.x} ${point.y}) scale(${compact ? '.78' : '1'})`)
    }
    draw(positionRef.current)
    return draw
  }, [compact, positionRef, quiet, route, secondEntrant])

  function closeDetails() {
    if (selected) nodeRefs.current.get(selected)?.focus({ preventScroll: true })
    select(null)
  }

  const zones = project ? [
    compact
      ? { label: project === 'danjine' ? '단지네 · 기능 지도' : '콘서트 예약 · 실습', x: 6, y: 6, w: 388, h: 225, color: 'oci' }
      : { label: project === 'danjine' ? '단지네 · 기능 지도' : '콘서트 예약 · 실습', x: 14, y: 8, w: 770, h: 322, color: 'oci' },
  ] : compact
    ? [
        { label: 'VERCEL · 공개 웹', x: 10, y: 78, w: 380, h: 85, color: 'web' },
        { label: '홈 · k3s', x: 10, y: 172, w: 380, h: 82, color: 'home' },
        { label: 'OCI · k3s', x: 10, y: 267, w: 380, h: 169, color: 'oci' },
      ]
    : [
        { label: 'VERCEL · 공개 웹', x: 193, y: 13, w: 937, h: 146, color: 'web' },
        { label: '홈 서버 · k3s', x: 491, y: 174, w: 639, h: 133, color: 'home' },
        { label: 'OCI · Oracle Cloud · k3s', x: 331, y: 352, w: 799, h: 138, color: 'oci' },
      ]
  const node = selected ? nodes[selected] : null
  const activeNode = route[step] ?? route[0]

  return <div className="server-map-visual" onKeyDown={event => {
    if (event.key === 'Escape' && selected) closeDetails()
  }}>
    <svg className="server-map-diagram" viewBox={project ? compact ? '0 0 400 237' : '0 0 800 337' : compact ? '0 0 400 442' : '0 0 1150 495'} role="group" aria-label="서버 구성">
      {zones.map(({ label, x, y, w, h, color }) => <g aria-hidden="true" key={color}>
        <rect x={x} y={y} width={w} height={h} rx={compact ? 13 : 20} className={`map-zone map-zone-${color}`} />
        <text x={project ? compact ? 128 : 199 : x + (compact ? 12 : 23)} y={y + (compact ? 18 : 25)} className="map-region">{label}</text>
      </g>)}
      <g aria-hidden="true">
        {diagram.edges.map(edge => {
          const key = edgeKey(edge.from, edge.to)
          const routeIndex = route.indexOf(edge.from)
          const active = overview
            ? highlighted.includes(edge.from) && highlighted.includes(edge.to)
            : (routeIndex >= 0 && route[routeIndex + 1] === edge.to) || (edge.from === secondEntrant && edge.to === route[1])
          const points = [layout[edge.from], ...((compact ? edge.mobile : edge.desktop) ?? []), layout[edge.to]]
          if (points.some(point => !point)) return null
          return <path key={key} data-edge={key}
            ref={element => { if (element) pathRefs.current.set(key, element) }}
            className={`map-wire${edge.kind ? ' map-wire-' + edge.kind : ''}${active ? ' map-wire-active' : highlighted.length ? ' map-wire-dim' : ''}`}
            d={'M' + points.map(point => point?.join(' ')).join(' L')}
          />
        })}
      </g>
      {deviceIds.map(id => {
        const device = nodes[id]
        const { name, art } = device
        const point = layout[id]
        if (!point) return null
        const [x, y] = point
        return <g key={id} data-node={id} role="button" tabIndex={0}
          ref={element => { if (element) nodeRefs.current.set(id, element) }}
          className={`map-device${highlighted.includes(id) || id === secondEntrant ? ' map-device-route' : highlighted.length ? ' map-device-dim' : ''}`}
          aria-label={`${name} 역할 보기`} aria-expanded={selected === id} aria-controls="map-node-details"
          transform={`translate(${x} ${y})`}
          onClick={() => select(selected === id ? null : id)}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              select(selected === id ? null : id)
            }
          }}>
          <rect className="map-device-hit" x={compact ? -43 : -60} y={compact ? -32 : -57} width={compact ? 86 : 120} height={compact ? 60 : 102} rx="10" />
          <g className="map-device-art" transform={compact ? 'scale(.57)' : undefined} aria-hidden="true">
            {activeNode === id && <path className="map-device-ping" d="M-50 1 0-23 50 1 0 26Z" />}
            <MapModels art={art} />
          </g>
          <text textAnchor="middle" y={compact ? 24 : 39} aria-hidden="true">{compact && 'short' in device ? device.short : name}</text>
        </g>
      })}
      <g ref={dot} aria-hidden="true" visibility="hidden" className="map-packet">
        <circle r="12" className="map-packet-glow" />
        <circle r="6.5" strokeWidth="2.5" stroke="#fff" />
      </g>
      {secondEntrant && <g ref={rival} aria-hidden="true" visibility="hidden" className="map-packet map-packet-rival">
        <circle r="12" className="map-packet-glow" /><circle r="6.5" strokeWidth="2.5" stroke="#fff" />
      </g>}
    </svg>
    <div className="map-node-details" id="map-node-details" aria-live="polite">
      {node && <>
        <div><small>{node.layer}</small><h2>{node.name}</h2></div>
        <p>{node.about} {'source' in node && <a href={node.source}>공개 자료 <ArrowUpRight size={13} aria-hidden="true" /></a>}</p>
        <button type="button" aria-label="역할 설명 닫기" onClick={closeDetails}><X size={18} aria-hidden="true" /></button>
      </>}
    </div>
  </div>
}
