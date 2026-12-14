import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { ArrowUpRight, MousePointer2, X } from 'lucide-react'
import { MapModels } from './MapModels'
import { desktop, edges, mobile, nodes } from './topology'
import type { NodeId } from './topology'

const responsiveMap = '(max-width: 830px)'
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

export function RouteDiagram({ route, step, positionRef, drawRef }: {
  route: NodeId[]
  step: number
  positionRef: RefObject<number>
  drawRef: RefObject<((position: number) => void) | null>
}) {
  const compact = useMedia(responsiveMap)
  const quiet = useMedia(reducedMotion)
  const layout = compact ? mobile : desktop
  const [selected, select] = useState<NodeId | null>(null)
  const pathRefs = useRef(new Map<string, SVGPathElement>())
  const nodeRefs = useRef(new Map<NodeId, SVGGElement>())
  const dot = useRef<SVGGElement>(null)
  const details = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (compact && selected) details.current?.scrollIntoView({ block: 'nearest' })
  }, [compact, selected])

  useImperativeHandle(drawRef, () => {
    const paths = route.slice(1).map((to, index) => pathRefs.current.get(edgeKey(route[index], to)))
    const segments = paths.flatMap(path => path ? [{ path, length: path.getTotalLength() }] : [])
    const totalLength = segments.reduce((sum, segment) => sum + segment.length, 0)
    function draw(current: number) {
      const packet = dot.current
      if (!packet) return
      const index = Math.floor(current)
      const returning = index === route.length - 1
      const hidden = quiet || current === 0 || index >= route.length || segments.length !== paths.length
      packet.setAttribute('visibility', hidden ? 'hidden' : 'visible')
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
  }, [compact, positionRef, quiet, route])

  function closeDetails() {
    if (selected) nodeRefs.current.get(selected)?.focus()
    select(null)
  }

  const zones = compact
    ? [
        { label: 'VERCEL · 공개 웹', x: 10, y: 119, w: 380, h: 109, color: 'web' },
        { label: '홈 서버 · k3s', x: 10, y: 251, w: 380, h: 121, color: 'home' },
        { label: 'OCI · Oracle Cloud', x: 10, y: 395, w: 380, h: 183, color: 'oci' },
      ]
    : [
        { label: 'VERCEL · 공개 웹', x: 193, y: 13, w: 937, h: 146, color: 'web' },
        { label: '홈 서버 · k3s', x: 491, y: 174, w: 639, h: 133, color: 'home' },
        { label: 'OCI · Oracle Cloud', x: 491, y: 352, w: 639, h: 132, color: 'oci' },
      ]
  const node = selected ? nodes[selected] : null

  return <div className="server-map-visual" onKeyDown={event => {
    if (event.key === 'Escape' && selected) closeDetails()
  }}>
    <svg className="server-map-diagram" viewBox={compact ? '0 0 400 588' : '0 0 1150 495'} role="group" aria-label="Portfolio, Blog, DevHub 서버 구성">
      {zones.map(({ label, x, y, w, h, color }) => <g aria-hidden="true" key={color}>
        <rect x={x} y={y} width={w} height={h} rx={compact ? 13 : 20} className={`map-zone map-zone-${color}`} />
        <text x={x + (compact ? 12 : 23)} y={y + (compact ? 18 : 25)} className="map-region">{label}</text>
      </g>)}
      <g aria-hidden="true">
        {edges.map(edge => {
          const key = edgeKey(edge.from, edge.to)
          const routeIndex = route.indexOf(edge.from)
          const active = routeIndex >= 0 && route[routeIndex + 1] === edge.to
          const points = [layout[edge.from], ...((compact ? edge.mobile : edge.desktop) ?? []), layout[edge.to]]
          return <path key={key}
            ref={element => { if (element) pathRefs.current.set(key, element) }}
            className={`map-wire ${active ? 'map-wire-active' : edge.kind ? 'map-wire-' + edge.kind : ''}`}
            d={'M' + points.map(point => point.join(' ')).join(' L')}
          />
        })}
      </g>
      {(Object.keys(nodes) as NodeId[]).map(id => {
        const { name, art } = nodes[id]
        const [x, y] = layout[id]
        const activeNode = route[step] ?? 'browser'
        return <g key={id} role="button" tabIndex={0}
          ref={element => { if (element) nodeRefs.current.set(id, element) }}
          className={`map-device ${route.includes(id) ? 'map-device-route' : ''}`}
          aria-label={`${name} 역할 보기`} aria-expanded={selected === id} aria-controls="map-node-details"
          transform={`translate(${x} ${y})`}
          onClick={() => select(selected === id ? null : id)}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              select(selected === id ? null : id)
            }
          }}>
          <rect className="map-device-hit" x={compact ? -44 : -60} y={compact ? -34 : -57} width={compact ? 88 : 120} height={compact ? 70 : 102} rx="10" />
          <g transform={compact ? 'scale(.66)' : undefined} aria-hidden="true">
            {activeNode === id && <path className="map-device-ping" d="M-50 1 0-23 50 1 0 26Z" />}
            <MapModels art={art} />
          </g>
          <text textAnchor="middle" y={compact ? 31 : 39} aria-hidden="true">{name}</text>
        </g>
      })}
      <g ref={dot} aria-hidden="true" visibility="hidden" className="map-packet">
        <circle r="12" className="map-packet-glow" />
        <circle r="6.5" strokeWidth="2.5" stroke="#fff" />
      </g>
    </svg>
    <div className="map-node-details" id="map-node-details" ref={details} aria-live="polite">
      {node ? <>
        <div><small>{node.layer}</small><h2>{node.name}</h2></div>
        <p>{node.about} {'source' in node && <a href={node.source}>공개 자료 <ArrowUpRight size={13} aria-hidden="true" /></a>}</p>
        <button type="button" aria-label="역할 설명 닫기" onClick={closeDetails}><X size={18} aria-hidden="true" /></button>
      </> : <p><MousePointer2 size={16} aria-hidden="true" /> 장치를 선택하면 서비스의 역할과 공개 자료를 볼 수 있어요.</p>}
    </div>
  </div>
}
