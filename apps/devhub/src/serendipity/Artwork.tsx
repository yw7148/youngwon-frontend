import sprite from './doodles.svg?no-inline'

export function Doodle({ icon, className }: { icon: string; className?: string }) {
  return <svg className={className} viewBox="0 0 40 40" aria-hidden="true"><use href={`${sprite}#${icon}`} width="40" height="40" /></svg>
}

export function Bloom() {
  return <svg className="ser-bloom" viewBox="0 0 40 40" aria-hidden="true">
    <g fill="currentColor">{Array.from({ length: 11 }, (_, index) =>
      <rect key={index} x="17.1" y=".5" width="5.8" height="20" rx="2.9" transform={`rotate(${index * 360 / 11} 20 20)`} />)}</g>
    <circle cx="20" cy="20" r="4.2" fill="#faf9f3" />
  </svg>
}

export function IdeaArt({ icons }: { icons: string[] }) {
  return <svg viewBox="0 0 178 148" fill="none" stroke="#262921" strokeLinejoin="round" strokeLinecap="round" strokeWidth="2.25" aria-hidden="true">
    <path d="M21 111Q-2 43 61 23T148 52Q180 108 135 125Q72 145 21 111Z" fill="#f5efce" stroke="none" />
    <ellipse cx="88" cy="130" rx="68" ry="6.3" fill="#d9dbc2" stroke="none" />
    <g transform="rotate(-9 86 75)">
      <rect x="39" y="19" width="92" height="108" rx="10" fill="#ffd66e" />
      <rect x="44" y="13" width="92" height="108" rx="10" fill="#fffef8" />
      <rect x="52" y="21" width="76" height="76" rx="7" fill="#dceadf" />
      <use href={`${sprite}#${icons[0]}`} x="62" y="31" width="56" height="56" />
      <path d="M64 108h35m6 0h6" />
    </g>
    <use href={`${sprite}#${icons[1]}`} x="116" y="84" width="42" height="42" transform="rotate(12 137 105)" />
    <use href={`${sprite}#${icons[2]}`} x="125" y="13" width="36" height="36" transform="rotate(9 143 31)" />
    <use href={`${sprite}#shine`} x="17" y="84" width="23" height="23" />
    <path d="M28 60h8m-4-4v8m116 14h7m-3.5-3.5v7M37 113l-5-3m8-1-2-6" />
  </svg>
}
