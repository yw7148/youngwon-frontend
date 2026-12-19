import { archiveRequests, isArchiveRequest } from './archives'
import type { ArchiveRequest } from './archives'
import { requests, usesBrowser } from './measurement'
import type { Service } from './measurement'
import type { NodeId } from './topology'

const examples = {
  blocked: { status: 'HTTP 401', route: ['browser', 'edge', 'homeGateway'] },
  login: { status: 'HTTP 200', route: ['browser', 'edge', 'traefik', 'auth', 'oracle'] },
  colleague: { status: 'HTTP 200', route: ['browser', 'edge', 'homeGateway', 'devhubApi', 'hermes'] },
} satisfies Record<string, { status: string; route: NodeId[] }>

type Example = keyof typeof examples
type CurrentRequest = Service | Example
export type Scenario = CurrentRequest | ArchiveRequest
const requestNames: Record<CurrentRequest, string> = {
  devhub: '공개 메모 조회', blocked: '비로그인 작업실 접근', colleague: 'AI 동료에게 질문',
  portfolio: '프로젝트 목록', blog: 'RSS 피드', login: '로그인 상태 확인',
}
export function requestName(request: Scenario) {
  return isArchiveRequest(request) ? archiveRequests[request].name : requestNames[request]
}

export const services = [
  {
    id: 'devhub', name: 'DevHub', requests: ['devhub', 'blocked', 'colleague'],
    nodes: ['browser', 'probe', 'edge', 'devhubWeb', 'homeGateway', 'devhubApi', 'hermes', 'sqlite', 'storage'],
  },
  {
    id: 'portfolio', name: 'Portfolio', requests: ['portfolio'],
    nodes: ['browser', 'probe', 'edge', 'portfolioWeb', 'traefik', 'portfolioGateway', 'portfolioApi', 'oracle'],
  },
  { id: 'blog', name: 'Blog', requests: ['blog'], nodes: ['browser', 'probe', 'blogWeb', 'rss'] },
  { id: 'auth', name: '인증', requests: ['login'], nodes: ['browser', 'edge', 'traefik', 'auth', 'oracle'] },
] as const satisfies readonly { id: string; name: string; requests: readonly CurrentRequest[]; nodes: readonly NodeId[] }[]

export type TracePlan = {
  route: NodeId[]
  service?: Service
  endpoint?: string
  exampleStatus?: string
  outcomes?: [string, string]
  source?: string
  secondEntrant?: NodeId
  explanation: Partial<Record<NodeId | 'response', string>>
  // At a transfer step the key is the destination, and the text describes the incoming hop.
  stepExplanation: Partial<Record<NodeId | 'response', string>>
}

export const stepNames: Record<NodeId, string> = {
  browser: '브라우저', probe: '실험실 중계', edge: 'Cloudflare', homeGateway: 'DevHub Gateway', devhubApi: 'DevHub API',
  traefik: 'Traefik', portfolioGateway: 'Portfolio Gateway', portfolioApi: 'Portfolio API', devhubWeb: 'DevHub 웹',
  portfolioWeb: 'Portfolio 웹', blogWeb: 'Blog 웹', rss: 'Blog RSS', hermes: 'Hermes',
  sqlite: 'SQLite', auth: 'Auth Server', oracle: 'Oracle DB', storage: 'Object Storage',
  entrantA: '예매자 A · B', entrantB: '예매자 B', concertApp: '콘서트 앱', concertQueue: '대기열', seatLock: '좌석 잠금',
  concertSeat: '예매 좌석', concertPayment: '예약 결제', danjineApp: '단지네', residentCheck: '입주민 확인',
  visitorRegistration: '방문 차량', maintenancePayment: '관리비',
}

export function makePlan(scenario: Scenario): TracePlan {
  if (isArchiveRequest(scenario)) return archiveRequests[scenario]
  if (scenario === 'blocked') return {
    route: examples.blocked.route, exampleStatus: examples.blocked.status,
    explanation: {
      browser: '로그인 정보 없이 작업실을 여는 장면입니다.',
      edge: 'Cloudflare Tunnel을 통해 작업실 요청이 홈으로 들어오는 예시입니다.',
      homeGateway: '로그인 정보가 없는 요청을 Gateway에서 거절합니다. DevHub API에 전달되지 않습니다.',
      response: '예시 응답이 브라우저로 돌아와 작업실 접근이 거절됩니다.',
    },
    stepExplanation: {
      browser: '로그인 정보 없이 작업실을 여는 장면입니다.',
      edge: '브라우저가 로그인 정보 없이 작업실 접근 요청을 Cloudflare로 보냅니다.',
      homeGateway: 'Cloudflare Tunnel로 들어온 작업실 접근 요청을 DevHub Gateway가 거절합니다.',
      response: 'DevHub Gateway의 접근 거절 응답이 Cloudflare를 거쳐 브라우저로 돌아옵니다.',
    },
  }
  if (scenario === 'login') return {
    route: examples.login.route, exampleStatus: examples.login.status,
    explanation: {
      browser: '브라우저에서 기존 로그인 세션을 복구하는 예시입니다.',
      edge: 'Cloudflare를 거쳐 OCI의 인증 주소로 접근합니다.',
      traefik: 'Traefik이 인증 요청을 Auth Server에 바로 전달합니다.',
      auth: 'OIDC 인증 서버가 로그인 흐름을 처리합니다.',
      oracle: '예시 계정과 권한을 읽는 단계를 보여 줍니다.',
      response: '로그인 결과가 앱으로 돌아오는 과정을 간략히 보여 줍니다.',
    },
    stepExplanation: {
      browser: '브라우저에서 기존 로그인 세션을 복구하는 예시입니다.',
      edge: '브라우저가 로그인 상태 확인 요청을 Cloudflare로 보냅니다.',
      traefik: 'Cloudflare가 로그인 상태 확인 요청을 Traefik에 보냅니다.',
      auth: 'Traefik이 인증 요청을 Auth Server에 바로 전달합니다.',
      oracle: 'Auth Server가 Oracle DB에 예시 계정과 권한 조회를 요청합니다.',
      response: 'Auth Server의 로그인 확인 응답이 Traefik과 Cloudflare를 거쳐 브라우저로 돌아옵니다.',
    },
  }
  if (scenario === 'colleague') return {
    route: examples.colleague.route, exampleStatus: examples.colleague.status,
    explanation: {
      browser: '관리자로 로그인했다고 가정하고 예시 질문을 고릅니다.',
      edge: 'Cloudflare Tunnel을 통해 요청이 홈으로 들어오는 예시입니다.',
      homeGateway: 'Gateway가 권한을 확인한 요청을 DevHub에 넘깁니다.',
      devhubApi: 'DevHub가 동료 의견 생성을 맡기는 장면입니다.',
      hermes: 'Hermes가 예시 의견을 만드는 단계입니다.',
      response: '작업 결과가 브라우저에 표시되는 장면입니다.',
    },
    stepExplanation: {
      browser: '관리자로 로그인했다고 가정하고 예시 질문을 고릅니다.',
      edge: '브라우저가 예시 질문 요청을 Cloudflare로 보냅니다.',
      homeGateway: 'Cloudflare Tunnel을 통해 질문 요청이 DevHub Gateway에 도착합니다.',
      devhubApi: 'DevHub Gateway가 권한을 확인한 질문 요청을 DevHub API에 넘깁니다.',
      hermes: 'DevHub API가 Hermes에 예시 동료 의견 생성을 요청합니다.',
      response: '예시 의견이 DevHub API와 Gateway, Cloudflare를 거쳐 브라우저에 표시됩니다.',
    },
  }

  const browserDirect = usesBrowser(scenario)
  const { method, url } = requests[scenario]
  const endpoint = `${method} ${url.replace('https://', '')}`
  const route: NodeId[] = browserDirect ? ['browser'] : ['browser', 'probe']
  const explanation: TracePlan['explanation'] = {
    browser: browserDirect ? '브라우저가 공개 목록에 직접 HEAD 요청을 보냅니다.' : '브라우저가 DevHub 실험실의 중계 함수에 측정을 요청합니다.',
    probe: '중계 함수가 고정된 공개 주소에 인증 없이 요청을 보냅니다.',
    response: '실제 측정값은 아래 결과에 표시됩니다. 지도 재생 시간은 설명용입니다.',
  }
  let stepExplanation: TracePlan['stepExplanation']
  if (scenario === 'blog') {
    route.push('rss')
    explanation.rss = 'Vercel에서 공개 RSS에 응답합니다. 캐시 응답일 수 있으며 글 조회수는 변경되지 않습니다.'
    stepExplanation = {
      browser: '브라우저에서 공개 RSS 조회를 시작합니다.',
      probe: '브라우저가 실험실 중계에 공개 RSS 조회를 요청합니다.',
      rss: '실험실 중계가 Vercel에서 제공하는 Blog RSS에 조회 요청을 보냅니다.',
      response: 'Blog RSS 응답이 실험실 중계를 거쳐 브라우저로 돌아옵니다.',
    }
  } else if (scenario === 'portfolio') {
    route.push('edge', 'traefik', 'portfolioGateway', 'portfolioApi')
    explanation.edge = 'Portfolio API의 공개 진입점이 OCI k3s에 연결됩니다.'
    explanation.traefik = 'Traefik이 Portfolio API 주소의 요청을 Portfolio Gateway에 전달합니다.'
    explanation.portfolioGateway = 'OCI k3s의 Portfolio Gateway가 프로젝트 목록 요청을 Portfolio API에 전달합니다.'
    explanation.portfolioApi = 'Portfolio API가 공개 프로젝트 목록에 응답합니다. 프로젝트가 0개여도 정상입니다.'
    stepExplanation = {
      browser: '브라우저에서 공개 프로젝트 목록 조회를 시작합니다.',
      probe: '브라우저가 실험실 중계에 공개 프로젝트 목록 조회를 요청합니다.',
      edge: '실험실 중계가 프로젝트 목록 요청을 Cloudflare로 보냅니다.',
      traefik: 'Cloudflare가 프로젝트 목록 요청을 Traefik에 전달합니다.',
      portfolioGateway: 'Traefik이 프로젝트 목록 요청을 Portfolio Gateway로 전달합니다.',
      portfolioApi: 'Portfolio Gateway가 프로젝트 목록 요청을 Portfolio API에 전달합니다.',
      response: 'Portfolio API의 목록 응답이 Gateway, Traefik, Cloudflare와 실험실 중계를 거쳐 브라우저로 돌아옵니다.',
    }
  } else {
    route.push('edge', 'homeGateway', 'devhubApi')
    explanation.edge = 'Cloudflare Tunnel이 DevHub API의 요청을 홈 k3s로 연결합니다.'
    explanation.homeGateway = '홈 Gateway는 익명 공개 메모 요청을 DevHub API로 전달합니다.'
    explanation.devhubApi = 'HEAD로 공개 메모 목록의 HTTP 상태와 응답 형식을 확인합니다.'
    stepExplanation = {
      browser: '브라우저에서 공개 메모 조회를 시작합니다.',
      probe: '브라우저가 실험실 중계에 공개 메모 조회를 요청합니다.',
      edge: browserDirect ? '브라우저가 공개 메모 목록의 HEAD 요청을 Cloudflare로 보냅니다.' : '실험실 중계가 공개 메모 요청을 Cloudflare로 보냅니다.',
      homeGateway: 'Cloudflare Tunnel을 통해 공개 메모 요청이 DevHub Gateway에 도착합니다.',
      devhubApi: 'DevHub Gateway가 공개 메모 요청을 DevHub API에 전달합니다.',
      response: browserDirect ? 'DevHub API 응답이 Gateway와 Cloudflare를 거쳐 브라우저로 돌아옵니다.' : 'DevHub API 응답이 Gateway, Cloudflare와 실험실 중계를 거쳐 브라우저로 돌아옵니다.',
    }
  }
  return { route, explanation, stepExplanation, service: scenario, endpoint }
}
