// @ts-check
export const catalogVersion = '1.0.0'
export const mcpPath = '/api/server-map-mcp'
export const mapSource = 'https://devhub.youngwon.me/lab/server-map'
export const operationsId = 'operations'

const mapChange = 'https://github.com/yw7148/youngwon-frontend/pull/55'
const concertSource = 'https://github.com/YoungWonBackendStudy/HHPlus-Concert-Reservation/blob/main/document/'
const publicEvidence = [mapSource, mapChange]
const evidence = {
  public: '공개 지도에서 관찰 가능한 요청 계약. 지도 응답으로 내부 홉이나 저장소 접근을 입증할 수 없습니다.',
  model: '공개 지도의 설명용 모형. 상태와 경로는 실측이나 실제 운영 접근 결과가 아닙니다.',
  practice: '공개 실습 문서에 근거한 합성 재생. 운영 트래픽, 좌석, 결제 데이터는 사용하지 않습니다.',
  synthetic: '공개 지도에 표시된 기능 범위를 모델링한 합성 예시. 원본 구현, API, 인프라를 추정하지 않습니다.',
}

/**
 * @param {string} name
 * @param {keyof typeof evidence} kind
 * @param {string | null} path
 * @param {string[]} route
 * @param {string[]} dependencies
 * @param {string} decision
 * @param {string} verification
 * @param {string[]} [sources]
 * @param {string | null} [observation]
 */
function flow(
  name,
  kind,
  path,
  route,
  dependencies,
  decision,
  verification,
  sources = publicEvidence,
  observation = null,
) {
  return { name, kind, evidence: evidence[kind], observation, path, route, dependencies, decision, verification, sources }
}

const flows = {
  devhub: flow('공개 메모 조회', 'public', 'HEAD https://devhub-api.youngwon.me/api/public/notes', [
    '운영 지도는 브라우저에서 공개 목록에 직접 요청합니다. 로컬과 프리뷰 지도는 고정 읽기 중계를 경유합니다.',
    '내부 경로 모형은 Cloudflare Tunnel → 홈 k3s DevHub Gateway → DevHub API를 설명합니다.',
    '브라우저에 응답 헤더가 돌아옵니다.',
  ], ['공개 메모 읽기 모델', '공개와 보호 경로를 분리하는 접근 경계'],
  '공개 목록은 익명으로 제공하고 공개 필드만 투영합니다. 지도는 본문 대신 응답 헤더를 관찰합니다.',
  '익명 HEAD가 2xx와 JSON Content-Type을 반환하는지 확인합니다. 별도 합성 GET에서 공개 필드만 노출되고 빈 목록도 정상인지 확인합니다.',
  publicEvidence, '공개 검증에서 익명 HEAD의 HTTP 200과 JSON Content-Type을 관찰했습니다. 실측은 공개 주소의 응답 헤더까지이며, 내부 홉과 저장소는 관찰 범위 밖입니다.'),
  blocked: flow('비로그인 작업실 접근', 'model', null, [
    '비로그인 브라우저 → 공개 진입점 → DevHub Gateway에서 거절 → 브라우저 (예시 401)',
  ], ['접근 경계'], '보호된 요청을 데이터 처리 전에 거절합니다.',
  '합성 보호 경로의 무자격 요청은 401이고 보호 처리기 호출 횟수는 0이어야 합니다.'),
  colleague: flow('AI 동료에게 질문', 'model', null, [
    '합성 브라우저 → 공개 진입점 → 접근 경계 → DevHub API → 예시 동료 결과 → 브라우저',
  ], ['접근 경계', '합성 응답 대역'], '권한 확인 후 작업을 위임하는 모습을 고정 예시로 재생합니다.',
  '고정 응답 대역을 사용해 허용·거절과 결과 표기를 확인합니다. 외부 AI 연결은 필요 없습니다.'),
  portfolio: flow('프로젝트 목록', 'public', 'GET https://portfolio-api.youngwon.me/api/v1/projects', [
    '브라우저 → 실험실의 고정 읽기 중계',
    '설명용 경로는 Cloudflare → OCI k3s Traefik → Portfolio Gateway → Portfolio API입니다.',
    '응답 헤더를 브라우저에 전달합니다.',
  ], ['공개 프로젝트 읽기 모델', 'OCI에 표시된 프로젝트 데이터 저장 역할'],
  '소개 웹 화면과 별개인 공개 목록입니다. 프로젝트가 없을 때도 정상 응답으로 다룹니다.',
  '2xx JSON 응답을 확인합니다. 합성 계약 테스트에서 빈 목록과 목록 항목의 공개 필드를 확인합니다.'),
  blog: flow('RSS 피드', 'public', 'GET https://blog.youngwon.me/rss.xml', [
    '브라우저 → 실험실의 고정 읽기 중계 → Vercel의 Astro RSS → 브라우저',
  ], ['공개 발행 글'], '게시물 조회수 동작과 RSS를 분리하며 캐시가 응답할 수 있습니다.',
  '2xx와 RSS/XML 유형을 확인합니다. 합성 피드에 공개 글만 있고 조회수 기록 호출이 없는지 점검합니다.'),
  login: flow('로그인 상태 확인', 'model', null, [
    '합성 브라우저 → Cloudflare → OCI k3s Traefik → OIDC Auth Server → Oracle DB의 합성 계정 → 브라우저',
  ], ['OIDC 역할', '합성 계정과 권한 데이터'], 'Traefik에서 인증 서버로 직접 전달되는 경로를 설명합니다.',
  '합성 로그인 콜백으로 유효·만료 상태를 재현하고 자격 증명이 응답과 로그에 없음을 확인합니다.'),
  concertQueue: flow('대기열 입장', 'practice', null, [
    '합성 관람객 → 콘서트 앱 → Redis 대기열 → 입장 또는 대기',
  ], ['대기 순서', '동시 활성 인원 한도'], '활성 토큰에만 좌석 조회를 허용합니다.',
  '활성 인원을 채우면 다음 사용자는 대기하고 자리가 나면 순서대로 입장합니다.', [mapSource, concertSource + 'queue-with-redis.md']),
  seatHold: flow('좌석 임시 선점', 'practice', null, [
    '합성 관람객 → 콘서트 앱 → 좌석 단위 잠금 → 임시 예약과 좌석 변경',
  ], ['좌석 단위 잠금', '예약과 좌석을 함께 바꾸는 트랜잭션'], '결제 전에 좌석을 임시로 확보합니다.',
  '빈 자리만 선점되고 사용 중인 좌석은 거절되며 트랜잭션 실패 시 예약과 좌석이 모두 복원됩니다.', [mapSource, concertSource + 'business-transaction-develop.md']),
  seatConflict: flow('같은 좌석 동시 시도', 'practice', null, [
    '합성 관람객 A·B → 콘서트 앱 → 같은 좌석의 잠금 경합 → A만 임시 선점 → 각 관람객',
  ], ['좌석 단위 잠금', '합성 좌석 한 개'], '같은 좌석에는 하나의 유효 예약만 허용합니다. A의 승리는 설명용으로 고정합니다.',
  '두 요청을 동시에 시작해 한 건만 선점하고 다른 건은 거절되며, 최종 저장 상태에도 유효 예약이 한 건인지 확인합니다.', [mapSource, concertSource + 'consistency-problem.md']),
  concertPayment: flow('결제로 예약 확정', 'practice', null, [
    '합성 관람객 → 콘서트 앱 → 합성 결제 → 좌석 확정 또는 거절',
  ], ['유효한 임시 예약', '합성 잔액과 결제 기록'], '잔액 사용, 결제 생성, 예약 확정을 함께 반영합니다.',
  '유효한 선점만 확정하고 실패 시 세 상태가 모두 이전 상태로 돌아가야 합니다.', [mapSource, concertSource + 'business-transaction-develop.md']),
  residentCheck: flow('입주민 인증', 'synthetic', null, [
    '합성 입주민 → 단지네 → 입주민 확인 → 이용 허용 또는 제한',
  ], ['합성 입주민 상태'], '입주민 확인 상태로 예시 기능의 접근을 나눕니다.',
  '확인·미확인 합성 사용자에게 허용·제한 상태가 각각 표시됩니다.', [mapSource + '?project=danjine']),
  visitorRegistration: flow('방문 차량 등록', 'synthetic', null, [
    '합성 입주민 → 단지네 → 입주민 확인 → 방문 차량 등록 예시',
  ], ['합성 입주민 상태', '합성 차량'], '확인된 입주민의 기능 접근을 시연합니다.',
  '확인된 사용자의 합성 등록만 완료되고 미확인 요청은 제한됩니다.', [mapSource + '?project=danjine']),
  maintenancePayment: flow('관리비 납부', 'synthetic', null, [
    '합성 입주민 → 단지네 → 입주민 확인 → 관리비 납부 상태 예시',
  ], ['합성 입주민 상태', '합성 납부 상태'], '외부 결제 연결 없이 완료 여부를 비교합니다.',
  '합성 결제 성공은 완료로 표시하고 실패 또는 미완료는 완료 상태로 바꾸지 않습니다.', [mapSource + '?project=danjine']),
}

/** @typedef {keyof typeof flows} RequestId */

/**
 * @param {string} name
 * @param {string} recordedRole
 * @param {string[]} dependencies
 * @param {RequestId[]} requestIds
 * @param {string} rationale
 * @param {string} check
 * @param {string[]} [sources]
 */
function service(
  name,
  recordedRole,
  dependencies,
  requestIds,
  rationale,
  check,
  sources = publicEvidence,
) {
  return { name, recordedRole, dependencies, requestIds, rationale, check, sources }
}

const services = {
  devhub: service('DevHub', '공개 메모 웹은 Vercel에서 제공하고 공개 지도는 API 경로를 홈 k3s로 설명합니다. SQLite 사본의 OCI 저장은 방문자 요청과 별개입니다.',
    ['공개 읽기 API', '접근 경계', 'SQLite 저장과 독립 백업'], ['devhub', 'blocked', 'colleague'],
    '공개 메모 접근은 작업실 권한과 분리하고 백업을 방문자 요청과 독립시킵니다.',
    '공개 읽기와 보호 경로를 각각 테스트합니다. 저장 범위까지 구현하는 경우 합성 사본 복구를 별도로 시험합니다.'),
  portfolio: service('Portfolio', 'Vercel 소개 페이지와 OCI의 프로젝트 목록 API가 별개입니다.',
    ['OCI의 진입·전달 역할', '프로젝트 데이터 저장 역할'], ['portfolio'],
    '소개 페이지와 목록 API를 각자 배포하고 각 공개 계약을 독립적으로 유지합니다.',
    '소개 페이지 렌더링과 빈 JSON 목록이 서로를 요구하지 않는지 확인합니다.'),
  blog: service('Blog', 'Vercel의 Astro가 공개 글 화면과 RSS를 제공합니다.',
    ['공개 발행 글', '캐시 가능한 피드 응답'], ['blog'],
    '공개 글과 피드는 같은 발행 자료에서 생성하되 피드 조회에는 쓰기 효과가 없습니다.',
    '합성 글을 발행하면 화면과 RSS에 표시되는지, 반복 RSS 조회가 조회수를 바꾸지 않는지 확인합니다.'),
  auth: service('인증', '공개 지도에 표시된 OCI의 OIDC 서비스입니다. 세 가지 공개 읽기는 로그인 없이 실행합니다.',
    ['OCI의 진입·전달 역할', '계정과 권한 저장 역할'], ['login'],
    '로그인 경계는 공개 읽기와 분리해 필요한 화면에만 적용합니다.',
    '합성 OIDC 흐름과 익명 공개 읽기를 별도로 재현해 접근 경계가 분리되는지 확인합니다.'),
  'concert-reservation': service('콘서트 예약', '공개 실습 설계에 근거한 대기열·좌석 경합·예약 확정의 과거 프로젝트 모형입니다.',
    ['Redis 대기열', '좌석 잠금', '합성 좌석과 결제'], ['concertQueue', 'seatHold', 'seatConflict', 'concertPayment'],
    '입장 인원 제어, 중복 선점 방지, 예약 확정을 별개 단계로 검증합니다.',
    '한 좌석과 두 합성 관람객으로 대기, 선점 경합, 합성 결제 성공·실패를 재현합니다.', [mapSource + '?project=concert-reservation']),
  danjine: service('단지네', '입주민 확인·방문 차량 등록·관리비 기능을 합성 상태로 보여 주는 과거 프로젝트 모형입니다.',
    ['합성 입주민·차량·납부 상태'], ['residentCheck', 'visitorRegistration', 'maintenancePayment'],
    '입주민 여부에 따른 기능 사용을 합성 상태만으로 모델링합니다.',
    '합성 입주민의 확인·미확인과 등록·납부 성공·실패를 확인합니다.', [mapSource + '?project=danjine']),
}

/** @typedef {keyof typeof services} ServiceId */
/** @typedef {typeof operationsId | `service:${ServiceId}` | `request:${RequestId}`} ScopeId */

/** @type {ServiceId[]} */
const operatingIds = ['devhub', 'portfolio', 'blog', 'auth']
export const serviceIds = /** @type {ServiceId[]} */ (Object.keys(services))
export const requestIds = /** @type {RequestId[]} */ (Object.keys(flows))

const architecture = {
  id: operationsId,
  name: '운영 전체',
  recordedRole: '공개 지도에서 Vercel 웹 화면, 홈 k3s의 DevHub, OCI의 Portfolio와 인증 경계를 확인할 수 있습니다.',
  dependencies: ['공개 진입점과 서비스별 라우팅', '홈과 OCI의 데이터 저장 역할', '요청과 독립된 백업'],
  serviceIds: operatingIds,
  sources: publicEvidence,
}

export function getArchitecture() {
  return { catalogVersion, ...architecture, services: operatingIds.map(getService) }
}

/** @param {ServiceId} id */
export function getService(id) {
  return { catalogVersion, id, ...services[id] }
}

/** @param {RequestId} id */
export function getRequestFlow(id) {
  const serviceId = serviceIds.find(key => services[key].requestIds.includes(id))
  if (serviceId === undefined) throw new Error('Request missing a catalog service')
  return { catalogVersion, id, serviceId, ...flows[id] }
}

/** @type {{ id: ScopeId, name: string, group?: string }[]} */
export const scopeOptions = [
  { id: operationsId, name: architecture.name },
  ...serviceIds.map(id => ({ id: /** @type {const} */ (`service:${id}`), name: services[id].name })),
  ...requestIds.map(id => ({
    id: /** @type {const} */ (`request:${id}`), name: flows[id].name, group: services[getRequestFlow(id).serviceId].name,
  })),
]
export const scopeIds = scopeOptions.map(item => item.id)

/**
 * @param {string | null} serviceId
 * @param {string | null} requestId
 */
export function scopeForSelection(serviceId, requestId) {
  return scopeOptions.find(item => item.id === (requestId ? 'request:' + requestId : 'service:' + serviceId))?.id ?? operationsId
}

/** @param {ScopeId} scopeId */
export function getScope(scopeId) {
  const selected = scopeOptions.find(item => item.id === scopeId)
  if (!selected) throw new Error('Unknown catalog scope')
  const service = serviceIds.find(id => scopeId === 'service:' + id)
  const requests = scopeId === operationsId
    ? operatingIds.flatMap(id => services[id].requestIds)
    : service ? services[service].requestIds : [/** @type {RequestId} */ (scopeId.slice('request:'.length))]
  return { scopeId, name: selected.name, overview: scopeId === operationsId ? getArchitecture() : service ? getService(service) : null, flows: requests.map(getRequestFlow) }
}

/** @param {ScopeId} scopeId */
export function getOverviewServices(scopeId) {
  const { overview } = getScope(scopeId)
  return !overview ? [] : 'services' in overview ? overview.services : [overview]
}

/** @param {ScopeId} scopeId */
export function getDecisions(scopeId) {
  return {
    catalogVersion, scopeId,
    overview: getOverviewServices(scopeId).map(({ id, rationale, sources }) => ({ serviceId: id, decision: rationale, sources })),
    decisions: getScope(scopeId).flows.map(({ id, kind, decision, sources }) => ({ requestId: id, kind, decision, sources })),
  }
}

/** @param {ScopeId} scopeId */
export function getVerification(scopeId) {
  return {
    catalogVersion, scopeId,
    overview: getOverviewServices(scopeId).map(({ id, check }) => ({ serviceId: id, verification: check })),
    scenarios: getScope(scopeId).flows.map(({ id, kind, verification }) => ({ requestId: id, kind, verification })),
  }
}

export const toolNames = /** @type {const} */ (['get_architecture', 'get_service', 'get_request_flow', 'get_decisions', 'get_verification'])

/** @param {ScopeId} scopeId */
export function callsForScope(scopeId) {
  const scope = getScope(scopeId)
  const routeCalls = scope.flows.map(({ id }) => ({ name: 'get_request_flow', arguments: { requestId: id } }))
  const overviewCall = scopeId === operationsId
    ? [{ name: 'get_architecture', arguments: {} }]
    : scope.overview ? [{ name: 'get_service', arguments: { serviceId: scope.overview.id } }] : []
  return [
    ...overviewCall, ...routeCalls,
    { name: 'get_decisions', arguments: { scopeId } },
    { name: 'get_verification', arguments: { scopeId } },
  ]
}
