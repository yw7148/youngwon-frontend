import styles from "./server-map-banner.module.css";

export default function ServerMapDiagram() {
  return (
    <svg className={styles.diagram} viewBox="0 0 304 88" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <linearGradient id="about-map-metal" x2=".32" y2="1">
          <stop stopColor="#fff"/>
          <stop offset="1" stopColor="#cadeef"/>
        </linearGradient>
        <linearGradient id="about-map-tube">
          <stop stopColor="#89ded3"/>
          <stop offset=".56" stopColor="#55c5bc"/>
          <stop offset="1" stopColor="#269393"/>
        </linearGradient>
        <linearGradient id="about-map-screen" x2="1" y2="1">
          <stop stopColor="#effaff"/>
          <stop offset="1" stopColor="#9fd2fd"/>
        </linearGradient>
        <g id="about-map-machine" stroke="#214f73" strokeWidth="1.65">
          <path d="M126 0 155-9 180 0V12L151 22 126 12Z" fill="#7ab6f3"/>
          <path d="M151 10 180 0V12L151 22Z" fill="#427bbd"/>
          <path d="M126 0 155-9 180 0 151 10Z" fill="url(#about-map-metal)"/>
          <path d="m131 7 8 3" stroke="#183f67" strokeWidth="2.5"/>
          <circle className={styles.activity} cx="146" cy="13" r="2" strokeWidth="1" fill="#37c8a0"/>
          <path d="m158 12 14-5" stroke="#b7d6ff"/>
        </g>
      </defs>
      <g fill="#155576" opacity=".10">
        <ellipse cx="35" cy="69" rx="32" ry="5"/>
        <ellipse cx="153" cy="71" rx="34" ry="6"/>
        <ellipse cx="275" cy="68" rx="28" ry="6"/>
      </g>
      <path className={styles.wire} d="M36 48H272" stroke="#7a9fba" strokeWidth="2.4" strokeDasharray="3 5"/>
      <g className={styles.packet}>
        <circle r="9" fill="#36a7eb" opacity=".21"/>
        <circle r="5" fill="#137aba" stroke="#fff" strokeWidth="2"/>
      </g>
      <g stroke="#214f73" strokeWidth="1.8">
        <path d="m18 64 13-5 17 4-13 6Z" fill="#a1bfdc"/>
        <path d="m28 50 10 2v11l-10-2Z" fill="#7facd9"/>
        <g transform="translate(7 9) skewY(12)">
          <rect x="3" y="0" width="53" height="40" rx="5" fill="#699fd1"/>
          <rect y="2" width="53" height="40" rx="5" fill="url(#about-map-metal)"/>
          <rect x="4" y="6" width="45" height="30" rx="2" fill="url(#about-map-screen)"/>
          <path d="M6 12h41" stroke="#7fadd1" strokeWidth="1.1"/>
          <path d="M8 9h1m3 0h1m3 0h1" strokeWidth="1.4"/>
          <path d="m22 16 13 9-6 1 3 6-4 1-3-6-4 4Z" fill="white" strokeWidth="1.3"/>
        </g>
      </g>
      <use href="#about-map-machine" y="46"/>
      <use href="#about-map-machine" y="31"/>
      <use href="#about-map-machine" y="16"/>
      <path d="m146 16 9-3 7 2.5-9 3Z" fill="#8fbbef" stroke="#427bbd" strokeWidth="1.3"/>
      <g stroke="#155c69" strokeWidth="1.8">
        <path d="M252 24V58C252 70 295 70 295 58V24Z" fill="url(#about-map-tube)"/>
        <path d="M252 36C252 48 295 48 295 36M252 48C252 60 295 60 295 48"/>
        <ellipse cx="273.5" cy="24" rx="21.5" ry="9" fill="#c6f9e9"/>
        <ellipse cx="273.5" cy="24" rx="12" ry="4" fill="#8fe4d3" stroke="#55bbaa" strokeWidth="1.3"/>
        <path d="m258 35 5 2m-5 10 5 2m-5 10 5 2" stroke="#e8fff9" strokeWidth="2.5"/>
      </g>
      <g className={styles.spark} stroke="#528cac" strokeWidth="1.5">
        <path d="M91 20h8m-4-4v8m118 44h6m-3-3v6M230 14v5m-2.5-2.5h5"/>
      </g>
    </svg>
  );
}
