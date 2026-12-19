import type { Project } from './archives'

export type NodeId = keyof typeof nodes

export const nodes = {
  browser: { name: '브라우저', layer: '방문자', art: 'browser', role: '방문자가 요청을 보내고 결과를 보는 곳입니다.', about: '실측에는 공개 응답 헤더가 도착할 때까지의 시간만 표시합니다.' },
  devhubWeb: { name: 'DevHub 웹', layer: 'Vercel · Vite', art: 'panel', role: '실험실과 공개 작업 메모를 보여 주는 정적 화면입니다.', about: '공개 메모를 읽을 때는 별도의 DevHub API를 호출합니다.', source: 'https://github.com/yw7148/youngwon-frontend/tree/main/apps/devhub' },
  portfolioWeb: { name: 'Portfolio 웹', layer: 'Vercel · Next.js', art: 'panel', role: 'youngwon.me에서 포트폴리오 화면을 제공합니다.', about: '이 실험에서 보내는 프로젝트 조회는 화면과 별도의 공개 API를 사용합니다.', source: 'https://github.com/yw7148/youngwon-frontend/tree/main/apps/portfolio' },
  blogWeb: { name: 'Blog 웹', layer: 'Vercel · Astro', art: 'panel', role: 'Astro가 공개 글을 읽어 화면을 만들고 Vercel이 응답을 캐시할 수 있습니다.', about: '글을 읽는 화면과 RSS 주소는 별도 경로입니다.', source: 'https://github.com/yw7148/blog.youngwon.me' },
  rss: { name: 'Blog RSS', layer: 'Vercel · Astro', art: 'feed', role: '발행 글로 RSS 피드를 만듭니다.', about: 'RSS GET은 게시물 조회수를 증가시키는 동작을 호출하지 않습니다. Vercel CDN이 피드를 응답할 수도 있습니다.', source: 'https://github.com/yw7148/blog.youngwon.me/blob/main/src/pages/rss.xml.ts' },
  probe: { name: '실험실 중계', layer: 'DevHub 웹과 같은 배포', art: 'probe', role: '브라우저에서 직접 읽을 수 없는 공개 응답을 대신 확인해요.', about: 'DevHub 함수가 고정된 공개 경로만 조회하고, 방문자의 쿠키와 토큰은 전달하지 않습니다.' },
  edge: { name: 'Cloudflare', layer: '공개 진입점', art: 'cloud', role: 'DevHub API 요청은 전용 Tunnel로 홈 k3s에 연결됩니다.', about: 'Portfolio API와 인증 요청은 OCI의 Traefik에 연결됩니다.', source: 'https://github.com/yw7148/server/blob/main/docs/devhub-home-tunnel-rollout.md' },
  homeGateway: { name: 'DevHub Gateway', short: 'DevHub GW', layer: '홈 k3s', art: 'gateway', role: '홈 k3s에 별도로 배포된 gateway-server입니다.', about: 'Cloudflare Tunnel에서 받은 요청을 DevHub API로 보냅니다. 작업실에는 관리자 권한이 필요합니다.', source: 'https://github.com/yw7148/gateway-server#devhub' },
  devhubApi: { name: 'DevHub API', layer: '홈 k3s', art: 'rack', role: '공개 메모와 관리자의 작업실 데이터를 다룹니다.', about: '지도에서는 익명 공개 목록의 응답 헤더만 확인합니다.', source: 'https://github.com/yw7148/youngwon-frontend/tree/main/apps/devhub#source-and-api-contract' },
  hermes: { name: 'Hermes', layer: '홈 k3s', art: 'hermes', role: 'DevHub에서 허용된 동료 작업을 맡습니다.', about: '이 지도 안의 AI 장면은 브라우저의 모의 재생입니다.', source: 'https://github.com/yw7148/server/blob/main/docs/devhub-home-tunnel-rollout.md' },
  sqlite: { name: 'SQLite', layer: '홈 k3s', art: 'database', role: 'DevHub 메모와 작업을 보관합니다.', about: '정기 작업이 SQLite 스냅샷을 만들고 OCI Object Storage에 사본을 보관합니다.', source: 'https://github.com/yw7148/server/blob/main/docs/devhub-sqlite-backup.md' },
  traefik: { name: 'Traefik', layer: 'OCI k3s · Ingress', art: 'ingress', role: '요청 주소에 따라 전달할 곳을 정해요.', about: '로그인은 Auth Server로, 프로젝트 조회는 Portfolio Gateway로 전달합니다.', source: 'https://github.com/yw7148/server/blob/main/apps/auth-server/base/ingress.yaml' },
  portfolioGateway: { name: 'Portfolio Gateway', short: 'Portfolio GW', layer: 'OCI k3s', art: 'gateway', role: 'OCI k3s에 별도로 배포된 gateway-server입니다.', about: 'Traefik에서 받은 요청을 Portfolio API에 전달합니다.', source: 'https://github.com/yw7148/server/blob/main/apps/portfolio/base/gateway-deployment.yaml' },
  portfolioApi: { name: 'Portfolio API', layer: 'OCI k3s', art: 'rack', role: '공개 프로젝트 목록을 읽기 전용으로 제공합니다.', about: '데이터가 비어 있어도 정상 응답이며, 웹의 소개 콘텐츠와 별도입니다.', source: 'https://github.com/yw7148/portfolio' },
  auth: { name: 'Auth Server', layer: 'OCI k3s', art: 'auth', role: '브라우저의 OIDC 로그인을 처리하고 서비스별 토큰을 발급합니다.', about: '익명 공개 조회 세 가지는 로그인 없이 실행합니다.', source: 'https://github.com/yw7148/server/tree/main/apps/auth-server' },
  oracle: { name: 'Oracle DB', layer: 'OCI', art: 'oracle', role: 'Portfolio 서비스와 인증 서버가 각자의 데이터를 읽고 저장합니다.', about: '공개 응답만으로 개별 DB 접근을 확인할 수는 없습니다.' },
  entrantA: { name: '예매자 A', layer: '합성 관람객', art: 'entrant', role: '같은 예시 좌석을 요청하는 두 관람객 중 한 명입니다.' },
  entrantB: { name: '예매자 B', layer: '합성 관람객', art: 'entrant', role: '같은 예시 좌석을 요청하는 두 관람객 중 한 명입니다.' },
  concertApp: { name: '콘서트 앱', layer: '예약 요청', art: 'rack', role: '대기열 확인, 좌석 선점, 결제는 앱의 서로 다른 요청입니다.' },
  concertQueue: { name: '대기열', layer: '예약 화면 입장', art: 'queue', role: 'Redis 대기열에서 순서와 활성 토큰을 관리하는 공개 실습 설계입니다.', source: 'https://github.com/YoungWonBackendStudy/HHPlus-Concert-Reservation/blob/main/document/queue-with-redis.md' },
  seatLock: { name: '좌석 잠금', layer: '동시성 제어', art: 'lock', role: '동일 좌석에 대해 여러 예약이 생기지 않도록 좌석 단위 분산락을 사용한 실습입니다.', source: 'https://github.com/YoungWonBackendStudy/HHPlus-Concert-Reservation/blob/main/document/consistency-problem.md' },
  concertSeat: { name: '예매 좌석', layer: '예약 상태', art: 'seat', role: '이 장치에는 합성 좌석의 임시 선점과 확정 상태를 표시합니다.' },
  concertPayment: { name: '예약 결제', layer: '예약 확정', art: 'payment', role: '실습 문서는 잔액 사용, 결제 생성, 예약 완료가 함께 반영되어야 한다고 설명합니다.', source: 'https://github.com/YoungWonBackendStudy/HHPlus-Concert-Reservation/blob/main/document/business-transaction-develop.md' },
  danjineApp: { name: '단지네', layer: '입주민 기능', art: 'panel', role: '입주민 인증, 방문 차량 등록, 관리비 납부라는 기능 범위를 보여 주는 과거 사례입니다.' },
  residentCheck: { name: '입주민 확인', layer: '기능 역할', art: 'resident', role: '입주민 확인이 필요한 기능의 접근 조건을 합성 사례로 보여 줍니다.' },
  visitorRegistration: { name: '방문 차량', layer: '기능 역할', art: 'visitor', role: '입주민의 방문 차량 등록을 합성 결과로 보여 줍니다.' },
  maintenancePayment: { name: '관리비', layer: '기능 역할', art: 'fee', role: '관리비 납부 기능을 합성 완료 상태로 보여 줍니다.' },
  storage: { name: 'Object Storage', short: 'Obj. Storage', layer: 'OCI', art: 'storage', role: '정기 작업이 만든 DevHub SQLite 사본을 보관합니다.', about: '예약된 백업은 방문자의 요청과 독립적으로 실행됩니다.', source: 'https://github.com/yw7148/server/blob/main/docs/devhub-sqlite-backup.md' },
} as const

type Point = [number, number]
type Layout = Partial<Record<NodeId, Point>>

export const desktop: Layout = {
  browser: [82, 232], probe: [244, 232], edge: [403, 307],
  devhubWeb: [305, 108], portfolioWeb: [510, 108], blogWeb: [715, 108], rss: [975, 108],
  homeGateway: [577, 251], devhubApi: [724, 251], hermes: [875, 251], sqlite: [1037, 251],
  traefik: [403, 428], portfolioGateway: [562, 428], portfolioApi: [689, 428], auth: [814, 428], oracle: [939, 428], storage: [1063, 428],
}

export const mobile: Layout = {
  browser: [64, 42], probe: [199, 42], edge: [335, 42],
  devhubWeb: [56, 135], portfolioWeb: [151, 135], blogWeb: [246, 135], rss: [342, 135],
  homeGateway: [56, 227], devhubApi: [151, 227], hermes: [246, 227], sqlite: [342, 227],
  traefik: [56, 322], portfolioGateway: [151, 322], portfolioApi: [246, 322], auth: [56, 405], oracle: [174, 405], storage: [342, 405],
}

type Edge = {
  from: NodeId
  to: NodeId
  desktop?: Point[]
  mobile?: Point[]
  kind?: 'backup' | 'dependency' | 'simulation'
}

export const edges: Edge[] = [
  { from: 'browser', to: 'probe' },
  { from: 'browser', to: 'edge', desktop: [[137, 232], [191, 307]], mobile: [[113, 42], [135, 11], [308, 11], [335, 24]] },
  { from: 'probe', to: 'edge', desktop: [[291, 232], [353, 307]] },
  { from: 'probe', to: 'rss', desktop: [[244, 153], [900, 153], [900, 108]], mobile: [[247, 51], [264, 72], [264, 76], [381, 76], [381, 135]] },
  { from: 'edge', to: 'homeGateway', desktop: [[460, 307], [506, 251]], mobile: [[391, 42], [393, 53], [393, 169], [18, 169], [18, 227]] },
  { from: 'homeGateway', to: 'devhubApi' },
  { from: 'devhubApi', to: 'hermes', kind: 'simulation' },
  { from: 'devhubApi', to: 'sqlite', kind: 'dependency', desktop: [[761, 218], [998, 218]], mobile: [[174, 198], [320, 198]] },
  { from: 'sqlite', to: 'storage', kind: 'backup', desktop: [[1085, 251], [1100, 327], [1100, 411]], mobile: [[375, 239], [379, 249], [379, 384]] },
  { from: 'edge', to: 'traefik', desktop: [[456, 319], [456, 404]], mobile: [[396, 42], [396, 264], [18, 264], [18, 322]] },
  { from: 'traefik', to: 'portfolioGateway' },
  { from: 'portfolioGateway', to: 'portfolioApi' },
  { from: 'portfolioApi', to: 'oracle', kind: 'dependency', desktop: [[721, 391], [907, 391]], mobile: [[298, 327], [306, 365], [202, 384]] },
  { from: 'traefik', to: 'auth', desktop: [[438, 451], [464, 478], [755, 478], [755, 441]], mobile: [[17, 322], [17, 400]] },
  { from: 'auth', to: 'oracle' },
]


export const projectMaps: Record<Project, { desktop: Layout; mobile: Layout; edges: Edge[] }> = {
  'concert-reservation': {
    desktop: {
      browser: [78, 183], entrantA: [78, 81], entrantB: [78, 283], concertApp: [275, 183],
      concertQueue: [484, 81], seatLock: [484, 183], concertPayment: [484, 283], concertSeat: [712, 183],
    },
    mobile: {
      browser: [49, 128], entrantA: [49, 55], entrantB: [49, 201], concertApp: [145, 128],
      concertQueue: [246, 55], seatLock: [246, 128], concertPayment: [246, 201], concertSeat: [350, 128],
    },
    edges: [
      { from: 'browser', to: 'concertApp' },
      { from: 'entrantA', to: 'concertApp', mobile: [[97, 55], [97, 117]] },
      { from: 'entrantB', to: 'concertApp', mobile: [[92, 201], [92, 137]] },
      { from: 'concertApp', to: 'concertQueue', mobile: [[181, 120], [198, 55]] },
      { from: 'concertApp', to: 'seatLock' },
      { from: 'seatLock', to: 'concertSeat' },
      { from: 'concertApp', to: 'concertPayment', mobile: [[191, 134], [204, 201]] },
      { from: 'concertPayment', to: 'concertSeat', mobile: [[293, 201], [294, 128]] },
    ],
  },
  danjine: {
    desktop: {
      browser: [92, 180], danjineApp: [291, 180], residentCheck: [499, 180],
      visitorRegistration: [700, 101], maintenancePayment: [700, 259],
    },
    mobile: {
      browser: [52, 128], danjineApp: [150, 128], residentCheck: [248, 128],
      visitorRegistration: [349, 76], maintenancePayment: [349, 181],
    },
    edges: [
      { from: 'browser', to: 'danjineApp' },
      { from: 'danjineApp', to: 'residentCheck' },
      { from: 'residentCheck', to: 'visitorRegistration', mobile: [[296, 128], [296, 76]] },
      { from: 'residentCheck', to: 'maintenancePayment', mobile: [[300, 128], [300, 181]] },
    ],
  },
}
