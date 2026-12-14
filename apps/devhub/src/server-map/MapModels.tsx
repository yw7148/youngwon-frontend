import { useId } from 'react'
import { nodes } from './topology'

type ModelKind = typeof nodes[keyof typeof nodes]['art']

function Slab({ tone = 'base' }: { tone?: 'base' | 'blue' }) {
  return <g className={`iso-${tone}`} strokeLinejoin="round">
    <path className="iso-left" d="M-40 0 0 19 40 0v9L0 28-40 9Z" />
    <path className="iso-right" d="M0 19 40 0v9L0 28Z" />
    <path className="iso-top" d="M-40 0 0-19 40 0 0 19Z" stroke="#fff" strokeOpacity=".85" strokeWidth="1.3" />
  </g>
}

function Rack({ layers = 1 }: { layers?: number }) {
  return <>{Array.from({ length: layers }, (_, i) => <g key={i} transform={`translate(0 ${-15 - i * 13}) scale(.82)`}>
    <Slab tone={layers > 1 ? 'blue' : 'base'} />
    <path d="M-34 5-6 18v6l-28-13Z" fill="#233b80" />
    <path d="m-29 10 4 2m4 2 2 1" stroke="#7affe4" strokeWidth="2.2" />
    <path d="m9 20 22-11" stroke="#2948a5" strokeWidth="3" />
  </g>)}</>
}

export function MapModels({ art }: { art: ModelKind }) {
  const gradient = useId()
  const painted = `url(#${gradient})`
  const red = art === 'oracle'

  return <g className="iso-model">
    <ellipse cy="16" rx="43" ry="14" fill="#233d7a" opacity=".12" />
    <Slab />
    {art === 'browser' || art === 'panel' || art === 'feed' ? <>
      <path d="m-13 0 15-8 17 7L3 7Z" fill="#849ed9" />
      <path d="M-4-17 6-13V0l-10 4Z" fill="#5776be" />
      <g transform="matrix(1 .31 0 1 0 -25)">
        <rect x="-32" y="-26" width="68" height="43" rx="5" fill="#6788d0" />
        <rect x="-35" y="-23" width="67" height="43" rx="5" fill="#1c3871" />
        <rect x="-31" y="-19" width="59" height="35" rx="2" fill={art === 'feed' ? '#c96a22' : '#4268e9'} />
        <path d="M-30-11H27" stroke="#c8dfff" />
        <path d="M-25-15h2m4 0h2m4 0h2" stroke="white" strokeWidth="2" />
        {art === 'browser' && <path d="m-9-6 17 10-8 1 5 7-4 2-5-8-5 4Z" fill="white" />}
        {art === 'panel' && <path d="m-18-4-7 6 7 6M14-4l7 6-7 6M5-5l-6 14" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" />}
        {art === 'feed' && <path d="M-9-6A17 17 0 0 1 8 10M-9 1a10 10 0 0 1 10 9M-9 11h1" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" />}
      </g>
    </> : null}
    {art === 'cloud' && <>
      <defs><linearGradient id={gradient} x2=".25" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#ffd777" /><stop offset="1" stopColor="#ff8e32" /></linearGradient></defs>
      <path d="M-25 1a14 14 0 0 1-4-28 17 17 0 0 1 15-14 21 21 0 0 1 38 10 16 16 0 0 1-1 32Z" fill="#c96125" />
      <path d="M-29-4a14 14 0 0 1-4-28 17 17 0 0 1 15-14 21 21 0 0 1 38 10 16 16 0 0 1-1 32Z" fill={painted} stroke="#ffe9b3" strokeWidth="1.5" />
      <path d="M-23-22H12m-7-7 7 7-7 7" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </>}
    {(art === 'gateway' || art === 'probe' || art === 'ingress') && <>
      <Rack />
      {art === 'ingress'
        ? <path d="m-17-20 14-6m0 0 15 1m-15-1 8-9m3-1-3 1 1 4m2 5 4 1-2 4" fill="none" stroke="#087987" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        : <path d="m-18-19 26-13m-12 0h12l-5 7m16 6-26 13m12 0H-7l5-7" fill="none" stroke="#3557c9" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
    </>}
    {art === 'rack' && <>
      <Rack layers={3} />
      <path d="m-14-41 14-7 14 7-14 7Zm0 6 14 7 14-7" fill="none" stroke="white" strokeWidth="2.7" strokeLinejoin="round" />
    </>}
    {art === 'hermes' && <>
      <path d="m-28-39 29 14 27-13V0L1 13-28-1Z" fill="#8860dc" />
      <path d="M1-25 28-38V0L1 13Z" fill="#6541bd" />
      <path d="m-28-39 28-14 28 15-27 13Z" fill="#c5a3fc" stroke="#fbf1ff" strokeWidth="1.7" />
      <path d="M-12-33q2 10 10 12-8 2-10 11-2-9-10-12 8-1 10-11ZM9-37l13 6" fill="white" stroke="white" strokeWidth="1.5" />
      <path d="M9-20v15m6-18v15m6-18v15" stroke="#c4aafc" strokeWidth="2" />
    </>}
    {(art === 'database' || art === 'oracle' || art === 'storage') && <>
      <defs><linearGradient id={gradient}><stop stopColor={red ? '#ffab95' : '#7399ff'} /><stop offset=".54" stopColor={red ? '#f36c65' : '#4368f5'} /><stop offset="1" stopColor={red ? '#cb4560' : '#253fc7'} /></linearGradient></defs>
      {art === 'storage' ? <>
        <path d="m-26-39 6 38a21 9 0 0 0 40 0l6-38Z" fill={painted} />
        <ellipse cy="-39" rx="26" ry="11" fill="#779bff" stroke="white" strokeWidth="1.6" />
        <ellipse cy="-39" rx="18" ry="6" fill="#2d46ae" />
        <path d="M-10-12v-11h7l3 3h10v8Z" fill="white" />
      </> : <>
        {[-15, -28, -41].map(y => <g key={y} transform={`translate(0 ${y})`}>
          <path d="M-25 0v11a25 10 0 0 0 50 0V0" fill={painted} />
          <ellipse rx="25" ry="10" fill={red ? '#ffb3a3' : '#91b7ff'} stroke="white" strokeWidth="1.4" />
          <path d="m-19 11 4 2" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
        </g>)}
        <ellipse cy="-41" rx="13" ry="4" fill={red ? '#d34a57' : '#5277e5'} />
      </>}
    </>}
    {art === 'auth' && <>
      <path d="M-20-42 6-52 27-43v17Q27-11 5 2l-7-3Z" fill="#087e93" />
      <path d="M-24-42-2-52l22 10v17Q20-10-2-1q-22-9-22-24Z" fill="#22aaa6" stroke="#90f2e5" strokeWidth="1.7" />
      <path d="m-13-25 7 7 14-17" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </>}
  </g>
}
