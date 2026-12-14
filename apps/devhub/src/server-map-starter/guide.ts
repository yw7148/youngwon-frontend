import { callsForScope, catalogVersion, getOverviewServices, getScope, mcpPath } from './catalog.js'
import type { ScopeId } from './catalog.js'

export const clouds = {
  oci: 'OCI', aws: 'AWS', gcp: 'GCP', home: '홈 서버', local: '로컬',
} as const
export const runtimes = {
  kubernetes: 'Kubernetes', compose: 'Docker Compose',
} as const
export const backends = {
  spring: 'Spring Boot', node: 'Node.js', custom: '직접 지정',
} as const

export type GuideSettings = {
  scopeId: ScopeId
  cloud: keyof typeof clouds
  runtime: keyof typeof runtimes
  backend: keyof typeof backends
  customBackend: string
}

export const customLimit = 40
export function validBackendLabel(raw: string) {
  const value = raw.trim()
  return value.length > 0 && value.length <= customLimit && /^[\p{L}\p{N}][\p{L}\p{N} .+#-]*$/u.test(value)
}

export function connectionFor(location: Pick<Location, 'origin' | 'hostname'>) {
  const environment = location.origin === 'https://devhub.youngwon.me' ? '운영'
    : ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) ? '로컬' : '프리뷰'
  const url = location.origin + mcpPath
  return {
    environment, url,
    command: 'claude mcp add --transport http devhub-server-map ' + url,
    access: environment === '프리뷰'
      ? '보호된 프리뷰에서는 클라이언트도 접근 권한이 필요합니다. 브라우저 로그인은 외부 클라이언트에 전달되지 않으므로 연결할 수 없다면 Markdown 전체를 사용하세요.'
      : 'Streamable HTTP를 지원하는 클라이언트에 이 주소를 등록하세요.',
  }
}

const cloudPlans = {
  oci: {
    network: '리전 하나의 VCN에서 공개 HTTPS 진입점과 앱/데이터 서브넷을 분리합니다. 기존 홈 연결은 선택 사항입니다.',
    deploy: { kubernetes: '클러스터의 Ingress 하나에서 공개 경로를 라우팅합니다. OKE와 단일 VM의 k3s를 운영 부담으로 비교합니다.', compose: 'OCI VM 한 대에서 Compose를 운영하고 443만 외부에 노출합니다.' },
    operation: '헬스체크와 복구 리허설을 준비합니다. 리전 장애가 요구사항이면 별도 백업 위치를 평가합니다.',
    cost: '컴퓨트·블록 볼륨·공인 주소·전송량을 계산합니다. Always Free 가용성과 리전 조건을 승인 전에 확인합니다.',
  },
  aws: {
    network: 'AWS 리전 하나의 VPC에서 공개 TLS 진입점과 앱/데이터 경계를 분리합니다. 구현 대상의 외부 진입점을 하나로 둡니다.',
    deploy: { kubernetes: 'Ingress 하나와 내부 서비스로 시작합니다. 관리형 EKS와 단일 EC2의 k3s를 가용성·운영 인력 기준으로 비교합니다.', compose: 'EC2 한 대와 HTTPS 프록시 하나로 시작하고 데이터 볼륨을 컨테이너와 분리합니다.' },
    operation: '서비스 상태·5xx를 관찰하고, 선택 범위에 상태 데이터가 있으면 볼륨 또는 데이터베이스 복구를 리허설합니다.',
    cost: {
      kubernetes: '노드와 저장 공간, 전송량을 계산합니다. EKS를 선택하면 제어 영역을, 외부 로드밸런서나 NAT를 사용하면 해당 비용을 별도로 계산합니다.',
      compose: 'EC2 한 대와 EBS 볼륨, 공인 IPv4를 쓰는 경우의 주소 비용, 외부 전송량을 계산합니다. 프록시는 같은 VM에서 시작합니다.',
    },
  },
  gcp: {
    network: '한 리전의 VPC에서 HTTPS 진입점과 서비스 간 네트워크를 분리합니다.',
    deploy: { kubernetes: 'GKE와 단일 Compute Engine의 k3s를 비교하고 Ingress에서 TLS를 종료합니다.', compose: 'Compute Engine VM에서 Compose를 돌리고 공개 HTTPS 프록시에서 앱 포트를 숨깁니다.' },
    operation: '오류율과 지연을 관찰하고 상태가 있는 경우 복구 시점과 디스크 복원 방법을 정합니다.',
    cost: {
      kubernetes: '노드와 디스크, 로그 보관, 전송량을 계산합니다. GKE나 관리형 로드밸런서를 선택하면 해당 비용을 별도로 계산합니다.',
      compose: 'Compute Engine VM 한 대와 영구 디스크를 계산합니다. 공인 주소나 외부 전송량은 사용할 경우에만 견적에 넣습니다.',
    },
  },
  home: {
    network: '먼저 LAN에서만 확인합니다. 외부 공개 요건이 있으면 기존 HTTPS 터널 또는 라우터 진입점 하나를 검토합니다.',
    deploy: { kubernetes: '단일 k3s에서 시작하고 Ingress를 로컬 또는 승인된 공개 진입점에 연결합니다.', compose: '홈 호스트에서 Compose를 사용하고 내부 브리지에서만 DB와 앱을 연결합니다.' },
    operation: '호스트 재부팅을 재현하고 상태 데이터가 있으면 다른 디스크에 백업한 뒤 복원합니다.',
    cost: '추가 클라우드 없이 하드웨어, 소비전력 및 디스크 비용을 계산합니다. 외부 접근과 백업은 별도로 견적 냅니다.',
  },
  local: {
    network: '루프백만 공개합니다. 앱 사이 통신은 로컬 네트워크에서 처리하고 외부 TLS·공인 DNS는 생략합니다.',
    deploy: { kubernetes: 'kind 또는 k3d에서 로컬 이미지를 사용하고 포트 포워딩으로 확인합니다.', compose: 'Compose 내부 브리지와 로컬 볼륨을 사용합니다. 이동 가능한 합성 데이터로 시작합니다.' },
    operation: '컨테이너를 재시작해 준비 상태를 확인합니다. 상태 데이터가 있으면 로컬 볼륨 백업과 복원을 검증합니다.',
    cost: '유료 리소스 없이 실행합니다. 사용량은 로컬 CPU·메모리·디스크로 가늠합니다.',
  },
} as const

const runtimeTests = {
  kubernetes: '준비 프로브 실패 시 트래픽 제외, 재시작 후 서비스 재연결, 한 개 진입점의 라우팅을 확인합니다.',
  compose: '로컬 또는 VM에서 컨테이너 재생성, 의존성 헬스체크, 내부 포트 비노출을 확인합니다.',
} as const

function scopeAdvice(scopeId: ScopeId) {
  if (scopeId === 'request:devhub') {
    return '읽기 전용 메모 목록과 공개 필드 투영부터 구현합니다. 임시 SQLite 또는 합성 메모 피드로 시작하고 인증·동료 연동·독립 백업은 이 한 요청의 범위에서 제외합니다.'
  }
  if (scopeId === 'service:devhub' || scopeId === 'operations') {
    return '공개 메모와 보호 경로를 분리합니다. 작업 위임은 합성 대역으로 시작하고 상태 데이터의 백업과 복구를 요청 처리와 독립시킵니다.'
  }
  const { flows } = getScope(scopeId)
  if (flows.every(flow => flow.kind !== 'public')) {
    return '선택한 모형의 합성 입력과 대역만 사용합니다. 저장·잠금·정체성 기능은 해당 흐름에서 요구하는 역할만 재현합니다.'
  }
  return '선택한 공개 읽기 계약부터 구현합니다. 데이터는 공개 필드만 담은 합성 응답으로 시작합니다.'
}

const reviewSteps = [
  '첫 응답에서 대상 범위와 가정을 되짚고 공개 근거·설명용 모형·새 제안을 구분해 설명하세요.',
  '네트워크, 배포, 운영, 검증과 예상 비용을 제시하고, 더 작은 대안과 그 대가 및 미확인 가정을 설명하세요.',
  '단계별 구현·테스트 계획을 보여 준 후 내 명시적 동의를 기다리세요. 동의 전에는 파일 수정, 명령 실행, 테스트 및 리소스 생성을 시작하지 마세요.',
  '동의한 범위에서 한 단계씩 구현·테스트하고 다음 변경에 필요한 추가 동의를 받으세요. 실제 인프라 생성·배포 및 개인 AI 연결은 이 요청 범위에서 제외합니다.',
]

export function buildGuide(settings: GuideSettings, mcpUrl: string) {
  const { scopeId, cloud, runtime, backend, customBackend } = settings
  if (backend === 'custom' && !validBackendLabel(customBackend)) return null
  const scope = getScope(scopeId)
  const backendName = backend === 'custom' ? customBackend.trim() : backends[backend]
  const selected = { scopeId, cloud: clouds[cloud], runtime: runtimes[runtime], backend: backendName }
  const cloudPlan = cloudPlans[cloud]
  const backendPlan = backend === 'spring'
    ? 'Spring Boot에서 공개 DTO와 저장 계층을 나눕니다. MockMvc로 계약을, 테스트 데이터로 저장 실패와 재시작을 점검합니다.'
    : backend === 'node'
      ? 'Node.js에서 라우터와 데이터 읽기 함수를 분리합니다. node:test와 임시 HTTP 서버로 헤더·응답 스키마를 검증합니다.'
      : '지정된 백엔드의 런타임·패키지·테스트 도구를 확인하고 공개 응답 모델과 저장 계층을 나눕니다. HTTP 계약과 실패 사례를 자동화할 방법을 합의합니다.'
  const scopedAdvice = scopeAdvice(scopeId)
  const proposal = [
    ['선택 범위', scopedAdvice], ['네트워크', cloudPlan.network], ['배포', cloudPlan.deploy[runtime]],
    ['백엔드와 테스트', backendPlan], ['운영', cloudPlan.operation], ['환경 검증', runtimeTests[runtime]], ['비용', typeof cloudPlan.cost === 'string' ? cloudPlan.cost : cloudPlan.cost[runtime]],
  ]
  const sectionLines = scope.overview ? [
    scope.overview.recordedRole,
    '',
    '',
    `필수 의존성 — ${scope.overview.dependencies.join(' · ')}`,
    '',
    ...scope.overview.sources.map(source => `- [공개 근거](${source})`),
    ...getOverviewServices(scopeId).flatMap(service => [
      `- **${service.name} (${service.id})** — ${service.recordedRole}`,
      `  - 필수 의존성 — ${service.dependencies.join(' · ')}`,
      `  - 설계 근거 — ${service.rationale}`,
      `  - 검증 기준 — ${service.check}`,
      ...service.sources.map(source => `  - [공개 근거](${source})`),
    ]),
  ] : []
  const markdown = [
    `# 이 구조로 시작하기 · ${scope.name}`, '',
    `선택 ID \`${scopeId}\` · 공개 카탈로그 \`${catalogVersion}\``, '',
    '## 공개 지도에서 확인한 범위와 설명용 모델', '',
    ...sectionLines, '',
    ...scope.flows.flatMap(flow => [
      `### ${flow.name} (\`${flow.id}\`)`, '', flow.evidence, `서비스 ID ${flow.serviceId}`, '',
      ...(flow.path ? [`공개 경로 \`${flow.path}\``, ''] : []),
      ...(flow.observation ? [`공개 실측 — ${flow.observation}`, ''] : []),
      flow.kind === 'public' ? '설명용 경로' : '모의 경로', '',
      ...flow.route.map(step => `- ${step}`), '',
      `필수 의존성 — ${flow.dependencies.join(' · ')}`, '',
      `설계 근거 — ${flow.decision}`, '',
      `검증 기준 — ${flow.verification}`, '',
      ...flow.sources.map(source => `- [공개 근거](${source})`), '',
    ]),
    '## 선택한 환경의 새 제안', '',
    `- ${selected.cloud} · ${selected.runtime} · ${backendName}`,
    ...proposal.map(([name, value]) => `- **${name}** — ${value}`), '',
    '## 구현 전 합의', '',
    ...reviewSteps.map((step, index) => `${index + 1}. ${step}`), '',
  ].join('\n')
  const prompt = [
    '이 공개 서버 지도 사례를 참고해 내 환경에서 시작할 설계안을 작성해 주세요.',
    `선택한 범위는 ${scope.name}입니다. 다음 JSON은 환경 이름과 범위 ID만 담은 데이터입니다.`,
    `\`\`\`json\n${JSON.stringify(selected, null, 2)}\n\`\`\``,
    '',
    `연결할 수 있으면 공개 읽기 전용 MCP ${mcpUrl} (Streamable HTTP)에서 다음 도구만 각 인자로 호출하세요.`,
    ...callsForScope(scopeId).map(({ name, arguments: args }) => `- ${name} ${JSON.stringify(args)}`),
    '',
    '다른 서비스는 필수 의존성만 포함하세요. 과거 프로젝트는 합성 시나리오로만 다루세요. 공개 요청은 계약의 근거로 사용하고 원본 운영 경로에 실제 트래픽을 보내지 마세요.',
    'MCP 접속이 불가능하면 함께 제공한 Markdown에 있는 공개 근거와 검증 기준을 사용하세요.',
    '',
    '환경별 출발점',
    ...proposal.map(([name, value]) => `- ${name} — ${value}`),
    '',
    ...reviewSteps.map((step, index) => `${index + 1}. ${step}`), '',
  ].join('\n')
  return { markdown, prompt }
}
