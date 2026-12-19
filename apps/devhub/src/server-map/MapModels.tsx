import {
  CarFront, Cloud, CreditCard, Footprints, ListOrdered, LockKeyhole, Receipt, Rss,
  Sparkles, Ticket, UserRoundCheck,
} from 'lucide-react'
import type { nodes } from './topology'

type ModelKind = typeof nodes[keyof typeof nodes]['art']

const archiveSymbols = {
  visitor: CarFront, resident: UserRoundCheck, payment: CreditCard, fee: Receipt,
  queue: ListOrdered, lock: LockKeyhole, seat: Ticket, entrant: Footprints, hermes: Sparkles, feed: Rss,
}

function Shape({ art }: { art: ModelKind }) {
  switch (art) {
    case 'browser': return <>
      <path className="model-detail" d="M0 5v8m-11 1h22" />
      <rect className="model-face" x="-24" y="-23" width="48" height="30" rx="5" />
      <path className="model-detail" d="M-8-6h16m-4-4 4 4-4 4" />
    </>
    case 'panel': return <>
      <path className="model-depth" d="M-22-21h44l4 4v29h-44l-4-4Z" />
      <rect className="model-face" x="-22" y="-21" width="44" height="29" rx="4" />
      <path className="model-detail" d="M-22-12h44m-36-4h1m4 0h1m-5 13h14m-14 5h20" />
    </>
    case 'probe': return <>
      <circle className="model-depth" cx="1" cy="-3" r="18" />
      <circle className="model-face" cy="-6" r="18" />
      <path className="model-detail" d="M-10-9h19l-4-4m4 4-4 4M10-2H-9l4 4m-4-4 4-4" />
    </>
    case 'cloud': return <Cloud className="model-face" x="-25" y="-29" size={50} strokeWidth={1.1} />
    case 'ingress': return <>
      <path className="model-depth" d="m0-24 23 17L0 14-23-7Z" />
      <path className="model-face" d="m0-24 23 17L0 10-23-7Z" />
      <path className="model-detail" d="M0-17v8m0 0-10 6m10-6 10 6" />
      <circle className="model-port" cx="-10" cy="-3" r="2.3" /><circle className="model-port" cx="10" cy="-3" r="2.3" />
    </>
    case 'gateway': return <>
      <path className="model-depth" d="M-25-9l8-11h34l8 11V9h-50Z" />
      <path className="model-face" d="M-25-9l8-11h34l8 11Z" />
      <path className="model-detail" d="M-25-9h50m-17-5h8m-3-3 3 3-3 3" />
      <rect className="model-port" x="-15" y="-3" width="8" height="6" rx="1" />
      <rect className="model-port" x="-3" y="-3" width="8" height="6" rx="1" />
      <circle className="model-status" cx="14" cy="0" r="2.2" />
    </>
    case 'rack': return <>
      <path className="model-depth" d="M-21-23h38l5 5v30h-38l-5-5Z" />
      <rect className="model-face" x="-21" y="-23" width="38" height="30" rx="4" />
      <path className="model-detail" d="M-21-8h38m-13-7h6M4 0h6" />
      <circle className="model-status" cx="-13" cy="-15" r="2" /><circle className="model-status" cx="-13" cy="0" r="2" />
    </>
    case 'database':
    case 'oracle': return <>
      <path className="model-depth" d="M-19-17h38V3c0 11-38 11-38 0Z" />
      <path className="model-detail" d="M-19-9c0 10 38 10 38 0m-38 8c0 10 38 10 38 0" />
      <ellipse className="model-face" cy="-17" rx="19" ry="7" />
    </>
    case 'auth': return <>
      <path className="model-depth" d="M0-25 20-17v11C20 5 7 13 0 16-7 13-20 5-20-6v-11Z" />
      <path className="model-face" d="M0-25 17-18v10c0 10-10 17-17 20-7-3-17-10-17-20v-10Z" />
      <path className="model-detail" d="m-7-7 5 5L7-12" />
    </>
    case 'storage': return <>
      <path className="model-depth" d="M-23-14l7-9h32l7 9v20h-46Z" />
      <path className="model-face" d="M-23-14l7-9h32l7 9Z" />
      <path className="model-detail" d="M-14-3h18" /><circle className="model-status" cx="14" cy="-3" r="2" />
    </>
    default: {
      const Symbol = archiveSymbols[art]
      return <Symbol className="model-symbol" x="-20" y="-25" size={40} strokeWidth={1.65} />
    }
  }
}

export function MapModels({ art }: { art: ModelKind }) {
  return <g className="map-model" data-symbol={art}>
    <ellipse className="model-shadow" cy="15" rx="22" ry="3" />
    <Shape art={art} />
  </g>
}
