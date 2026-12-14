export type NodeId = keyof typeof nodes

export const nodes = {
  browser: { name: '브라우저', layer: '방문자', art: 'browser', about: '방문자가 요청을 보내고 결과를 보는 곳입니다. 실측에는 공개 응답 헤더가 도착할 때까지의 시간만 표시합니다.' },
  devhubWeb: { name: 'DevHub 웹', layer: 'Vercel · Vite', art: 'panel', about: '실험실과 공개 작업 메모를 보여 주는 정적 화면입니다. 공개 메모를 읽을 때는 별도의 DevHub API를 호출합니다.', source: 'https://github.com/yw7148/youngwon-frontend/tree/main/apps/devhub' },
  portfolioWeb: { name: 'Portfolio 웹', layer: 'Vercel · Next.js', art: 'panel', about: 'youngwon.me에서 포트폴리오 화면을 제공합니다. 이 실험에서 보내는 프로젝트 조회는 화면과 별도의 공개 API를 사용합니다.', source: 'https://github.com/yw7148/youngwon-frontend/tree/main/apps/portfolio' },
  blogWeb: { name: 'Blog 웹', layer: 'Vercel · Astro', art: 'panel', about: 'Astro가 공개 글을 읽어 화면을 만들고 Vercel이 응답을 캐시할 수 있습니다. 글을 읽는 화면과 RSS 주소는 별도 경로입니다.', source: 'https://github.com/yw7148/blog.youngwon.me' },
  rss: { name: 'Blog RSS', layer: 'Vercel · Astro', art: 'feed', about: '발행 글로 RSS 피드를 만듭니다. RSS GET은 게시물 조회수를 증가시키는 동작을 호출하지 않습니다. Vercel CDN이 피드를 응답할 수도 있습니다.', source: 'https://github.com/yw7148/blog.youngwon.me/blob/main/src/pages/rss.xml.ts' },
  probe: { name: '실험실 중계', layer: 'DevHub 웹과 같은 배포', art: 'probe', about: '브라우저 교차 출처 접근이 허용되지 않는 환경에서, DevHub에 포함된 함수가 고정된 공개 경로만 조회합니다. 방문자의 쿠키와 토큰은 전달하지 않습니다.' },
  edge: { name: 'Cloudflare', layer: '공개 진입점', art: 'cloud', about: 'DevHub API는 전용 Tunnel을 통해 홈 Gateway로 들어갑니다. Portfolio API는 OCI의 공개 Ingress에 연결됩니다.', source: 'https://github.com/yw7148/server/blob/main/docs/devhub-home-tunnel-rollout.md' },
  homeGateway: { name: 'DevHub Gateway', layer: '홈 k3s', art: 'gateway', about: 'Cloudflare Tunnel이 전달한 요청을 홈 DevHub API로 보냅니다. 공개 메모는 익명 조회가 가능하며 작업실은 관리자 권한이 필요합니다.', source: 'https://github.com/yw7148/gateway-server#devhub' },
  devhubApi: { name: 'DevHub API', layer: '홈 k3s', art: 'rack', about: '공개 메모와 관리자의 작업실 데이터를 다룹니다. 지도에서는 익명 공개 목록의 응답 헤더만 확인합니다.', source: 'https://github.com/yw7148/youngwon-frontend/tree/main/apps/devhub#source-and-api-contract' },
  hermes: { name: 'Hermes', layer: '홈 k3s', art: 'hermes', about: 'DevHub에서 허용된 동료 작업을 맡습니다. 이 지도 안의 AI 장면은 브라우저의 모의 재생입니다.', source: 'https://github.com/yw7148/server/blob/main/docs/devhub-home-tunnel-rollout.md' },
  sqlite: { name: 'SQLite', layer: '홈 k3s', art: 'database', about: 'DevHub 메모와 작업을 보관합니다. 정기 작업이 SQLite 스냅샷을 만들고 OCI Object Storage에 사본을 보관합니다.', source: 'https://github.com/yw7148/server/blob/main/docs/devhub-sqlite-backup.md' },
  portfolioGateway: { name: 'Portfolio GW', layer: 'OCI k3s', art: 'gateway', about: 'OCI Ingress를 거쳐 도착한 Portfolio API 요청을 내부 애플리케이션에 전달합니다.', source: 'https://github.com/yw7148/gateway-server#kubernetes-전환' },
  portfolioApi: { name: 'Portfolio API', layer: 'OCI k3s', art: 'rack', about: '공개 프로젝트 목록을 읽기 전용으로 제공합니다. 데이터가 비어 있어도 정상 응답이며, 웹의 소개 콘텐츠와 별도입니다.', source: 'https://github.com/yw7148/portfolio' },
  auth: { name: 'Auth Server', layer: 'OCI k3s', art: 'auth', about: '브라우저의 OIDC 로그인을 처리하고 서비스별 토큰을 발급합니다. 익명 공개 조회 세 가지는 로그인 없이 실행합니다.', source: 'https://github.com/yw7148/server/tree/main/apps/auth-server' },
  oracle: { name: 'Oracle DB', layer: 'OCI', art: 'oracle', about: 'Portfolio 서비스와 인증 서버가 각자의 데이터를 읽고 저장합니다. 공개 응답만으로 개별 DB 접근을 확인할 수는 없습니다.' },
  storage: { name: 'Object Storage', layer: 'OCI', art: 'storage', about: '정기 작업이 만든 DevHub SQLite 사본을 보관합니다. 예약된 백업은 방문자의 요청과 독립적으로 실행됩니다.', source: 'https://github.com/yw7148/server/blob/main/docs/devhub-sqlite-backup.md' },
} as const

type Point = [number, number]
type Layout = Record<NodeId, Point>

export const desktop: Layout = {
  browser: [82, 232], probe: [244, 232], edge: [403, 307],
  devhubWeb: [305, 108], portfolioWeb: [510, 108], blogWeb: [715, 108], rss: [975, 108],
  homeGateway: [577, 251], devhubApi: [724, 251], hermes: [875, 251], sqlite: [1037, 251],
  portfolioGateway: [562, 428], portfolioApi: [689, 428], auth: [814, 428], oracle: [939, 428], storage: [1063, 428],
}

export const mobile: Layout = {
  browser: [64, 63], probe: [199, 63], edge: [335, 63],
  devhubWeb: [56, 190], portfolioWeb: [151, 190], blogWeb: [246, 190], rss: [342, 190],
  homeGateway: [56, 325], devhubApi: [151, 325], hermes: [246, 325], sqlite: [342, 325],
  portfolioGateway: [56, 451], portfolioApi: [151, 451], auth: [273, 451], oracle: [151, 545], storage: [342, 545],
}

export const edges: {
  from: NodeId
  to: NodeId
  desktop?: Point[]
  mobile?: Point[]
  kind?: 'backup' | 'dependency' | 'simulation'
}[] = [
  { from: 'browser', to: 'probe' },
  { from: 'browser', to: 'edge', desktop: [[137, 232], [191, 307]], mobile: [[64, 104], [335, 104]] },
  { from: 'probe', to: 'edge', desktop: [[291, 232], [353, 307]] },
  { from: 'probe', to: 'rss', desktop: [[244, 151], [926, 151]], mobile: [[199, 120], [371, 120], [381, 135], [381, 175]] },
  { from: 'edge', to: 'homeGateway', desktop: [[460, 307], [506, 251]], mobile: [[391, 63], [393, 74], [393, 246], [20, 246], [20, 325]] },
  { from: 'homeGateway', to: 'devhubApi' },
  { from: 'devhubApi', to: 'hermes', kind: 'simulation' },
  { from: 'devhubApi', to: 'sqlite', kind: 'dependency', desktop: [[761, 289], [998, 289]], mobile: [[175, 359], [321, 359]] },
  { from: 'sqlite', to: 'storage', kind: 'backup', desktop: [[1075, 311], [1100, 327], [1100, 411]], mobile: [[373, 347], [379, 359], [379, 516]] },
  { from: 'edge', to: 'portfolioGateway', desktop: [[450, 307], [474, 328], [474, 409], [495, 428]], mobile: [[395, 63], [395, 389], [20, 389], [20, 451]] },
  { from: 'portfolioGateway', to: 'portfolioApi' },
  { from: 'portfolioApi', to: 'oracle', kind: 'dependency', desktop: [[731, 462], [897, 462]] },
  { from: 'browser', to: 'auth', kind: 'simulation', desktop: [[82, 378], [115, 405], [449, 405], [490, 340], [777, 340]], mobile: [[5, 63], [5, 492], [273, 492]] },
  { from: 'auth', to: 'oracle' },
]
