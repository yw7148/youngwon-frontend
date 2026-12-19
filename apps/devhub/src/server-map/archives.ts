import type { TracePlan } from './scenarios'

const concertDocs = 'https://github.com/YoungWonBackendStudy/HHPlus-Concert-Reservation/blob/main/document/'

export const projects = [
  { id: 'concert-reservation', name: '콘서트 예약', requests: ['concertQueue', 'seatHold', 'seatConflict', 'concertPayment'] },
  { id: 'danjine', name: '단지네', requests: ['residentCheck', 'visitorRegistration', 'maintenancePayment'] },
] as const

export type Project = typeof projects[number]['id']
export type ArchiveRequest = typeof projects[number]['requests'][number]

export const archiveRequests = {
  concertQueue: {
    name: '대기열 입장',
    route: ['browser', 'concertApp', 'concertQueue'],
    source: concertDocs + 'queue-with-redis.md',
    explanation: {
      browser: '예시 관람객이 예약 화면에 입장할 차례를 확인합니다.',
      concertApp: '콘서트 앱은 대기 토큰이 활성 상태인지 확인합니다.',
      concertQueue: '실습에서는 대기 순서와 동시에 예약 화면에 들어갈 수 있는 인원을 관리했습니다.',
      response: '활성 상태가 된 예시 관람객이 좌석을 조회할 수 있습니다.',
    },
    stepExplanation: {
      browser: '예시 관람객이 예약 화면에 입장할 차례를 확인합니다.',
      concertApp: '브라우저가 콘서트 앱에 예약 화면 입장을 요청합니다.',
      concertQueue: '콘서트 앱이 대기열에 대기 토큰의 활성 상태 확인을 요청합니다.',
      response: '입장 가능 여부가 콘서트 앱을 거쳐 브라우저로 돌아옵니다.',
    },
    outcomes: ['입장 가능 · 활성 토큰으로 좌석 조회', '대기 유지 · 아직 순서가 오지 않음'],
  },
  seatHold: {
    name: '좌석 임시 선점',
    route: ['browser', 'concertApp', 'seatLock', 'concertSeat'],
    source: concertDocs + 'business-transaction-develop.md',
    explanation: {
      browser: '예시 관람객이 A-07 좌석을 고릅니다.',
      concertApp: '앱이 좌석의 현재 상태를 확인하는 예약 절차를 시작합니다.',
      seatLock: '같은 좌석의 선점 처리가 겹치지 않도록 좌석 단위로 잠급니다.',
      concertSeat: '예약 생성과 좌석 상태 변경이 함께 반영됩니다.',
      response: 'A-07이 임시 선점됩니다. 예약을 확정하려면 결제가 필요합니다.',
    },
    stepExplanation: {
      browser: '예시 관람객이 A-07 좌석을 고릅니다.',
      concertApp: '브라우저가 콘서트 앱에 A-07 임시 선점을 요청합니다.',
      seatLock: '콘서트 앱이 선점 처리가 겹치지 않도록 좌석 잠금을 시도합니다.',
      concertSeat: '잠금으로 보호된 임시 예약과 좌석 상태가 예매 좌석에 함께 반영됩니다.',
      response: 'A-07 임시 선점 결과가 좌석 잠금 구간과 콘서트 앱을 거쳐 브라우저로 돌아옵니다.',
    },
    outcomes: ['임시 선점 · 결제 전 좌석 확보', '선점 거절 · 이미 사용 중인 좌석'],
  },
  seatConflict: {
    name: '같은 좌석 동시 시도',
    route: ['entrantA', 'concertApp', 'seatLock', 'concertSeat'],
    secondEntrant: 'entrantB',
    source: concertDocs + 'consistency-problem.md',
    explanation: {
      entrantA: '예매자 A와 B가 같은 합성 좌석 A-07을 동시에 요청합니다.',
      concertApp: '두 요청이 같은 좌석을 대상으로 서로 독립적으로 처리됩니다.',
      seatLock: '이 예시에서는 A가 먼저 잠금을 얻습니다. B는 잠금을 얻지 못해 이 시도를 종료합니다.',
      concertSeat: 'A의 예약과 좌석 상태 변경만 함께 반영됩니다.',
      response: '예매자 A가 A-07을 임시 선점했고, 예매자 B는 거절됐습니다.',
    },
    stepExplanation: {
      entrantA: '예매자 A와 B가 같은 합성 좌석 A-07을 고릅니다.',
      concertApp: '예매자 A와 B가 같은 좌석의 선점을 콘서트 앱에 동시에 요청합니다.',
      seatLock: '콘서트 앱이 두 요청을 좌석 잠금으로 보내면 A가 잠금을 얻고 B는 여기서 중단됩니다.',
      concertSeat: '좌석 잠금을 얻은 A의 선점만 예매 좌석에 반영됩니다.',
      response: 'A-07 임시 선점 결과가 좌석 잠금 구간과 콘서트 앱을 거쳐 예매자 A에게 돌아옵니다.',
    },
    outcomes: ['예매자 A · A-07 임시 선점', '예매자 B · 잠금 획득 실패로 거절'],
  },
  concertPayment: {
    name: '결제로 예약 확정',
    route: ['browser', 'concertApp', 'concertPayment', 'concertSeat'],
    source: concertDocs + 'business-transaction-develop.md',
    explanation: {
      browser: '예시 관람객이 자신이 임시 선점한 좌석의 결제를 요청합니다.',
      concertApp: '앱이 유효한 임시 예약을 확인하고 결제를 시작합니다.',
      concertPayment: '문서상 잔액 사용, 결제 생성, 예약 완료는 함께 반영되어야 합니다.',
      concertSeat: '결제가 완료되면 임시 예약이 확정됩니다.',
      response: '이 예시의 결제와 예약 확정이 완료됩니다.',
    },
    stepExplanation: {
      browser: '예시 관람객이 임시 선점한 좌석의 결제를 시작합니다.',
      concertApp: '브라우저가 콘서트 앱에 임시 예약의 결제를 요청합니다.',
      concertPayment: '콘서트 앱이 유효한 임시 예약을 예약 결제 단계로 넘깁니다.',
      concertSeat: '완료된 예약 결제가 예매 좌석의 확정 상태에 반영됩니다.',
      response: '예약 확정 결과가 결제 구간과 콘서트 앱을 거쳐 브라우저로 돌아옵니다.',
    },
    outcomes: ['예약 확정 · 유효한 예약의 결제 완료', '확정 거절 · 유효한 임시 예약을 확인하지 못함'],
  },
  residentCheck: {
    name: '입주민 인증',
    route: ['browser', 'danjineApp', 'residentCheck'],
    explanation: {
      browser: '합성 입주민이 입주민 전용 기능에 접근합니다.',
      danjineApp: '앱이 입주민 확인 결과를 바탕으로 기능 접근을 나눕니다.',
      residentCheck: '이 시뮬레이션은 확인된 입주민과 확인되지 않은 사용자를 비교합니다.',
      response: '확인된 예시 입주민에게 전용 기능이 열립니다.',
    },
    stepExplanation: {
      browser: '합성 입주민이 입주민 전용 기능에 접근합니다.',
      danjineApp: '브라우저가 단지네 앱에 입주민 인증을 요청합니다.',
      residentCheck: '단지네 앱이 전용 기능 접근을 위해 입주민 확인 단계로 요청을 넘깁니다.',
      response: '입주민 전용 기능의 이용 가능 여부가 단지네 앱을 거쳐 브라우저로 돌아옵니다.',
    },
    outcomes: ['이용 가능 · 입주민 확인 완료', '이용 제한 · 입주민 확인 필요'],
  },
  visitorRegistration: {
    name: '방문 차량 등록',
    route: ['browser', 'danjineApp', 'residentCheck', 'visitorRegistration'],
    explanation: {
      browser: '확인된 예시 입주민이 방문 차량을 등록합니다.',
      danjineApp: '앱이 방문 차량 기능으로 요청을 전달합니다.',
      residentCheck: '이 사례에서는 입주민 확인 여부에 따라 등록 기능 접근을 비교합니다.',
      visitorRegistration: '합성 방문 차량 등록 결과를 보여 줍니다.',
      response: '예시 입주민에게 방문 차량 등록 완료가 표시됩니다.',
    },
    stepExplanation: {
      browser: '예시 입주민이 방문 차량 등록을 시작합니다.',
      danjineApp: '브라우저가 단지네 앱에 방문 차량 등록을 요청합니다.',
      residentCheck: '단지네 앱이 방문 차량을 등록할 수 있는 입주민인지 확인합니다.',
      visitorRegistration: '입주민 확인을 통과한 예시 요청이 방문 차량 등록 기능으로 전달됩니다.',
      response: '방문 차량 등록 결과가 단지네 앱을 통해 브라우저에 표시됩니다.',
    },
    outcomes: ['등록 완료 · 입주민의 합성 방문 요청', '등록 제한 · 입주민 확인 필요'],
  },
  maintenancePayment: {
    name: '관리비 납부',
    route: ['browser', 'danjineApp', 'residentCheck', 'maintenancePayment'],
    explanation: {
      browser: '합성 입주민이 예시 관리비의 납부 흐름을 시작합니다.',
      danjineApp: '앱이 관리비 기능을 엽니다.',
      residentCheck: '확인된 예시 입주민의 납부 화면을 보여 줍니다.',
      maintenancePayment: '이 장면은 납부 완료와 완료되지 않은 상태를 비교합니다.',
      response: '예시 화면에 납부 완료가 표시됩니다.',
    },
    stepExplanation: {
      browser: '합성 입주민이 예시 관리비의 납부 흐름을 시작합니다.',
      danjineApp: '브라우저가 단지네 앱에 관리비 납부 기능을 요청합니다.',
      residentCheck: '단지네 앱이 납부 기능을 이용할 수 있는 입주민인지 확인합니다.',
      maintenancePayment: '입주민 확인을 통과한 예시 요청이 관리비 납부 기능으로 전달됩니다.',
      response: '관리비 납부 결과가 단지네 앱을 통해 브라우저에 표시됩니다.',
    },
    outcomes: ['납부 완료 · 합성 완료 상태 표시', '납부 미완료 · 완료로 표시되지 않음'],
  },
} satisfies Record<ArchiveRequest, TracePlan & { name: string }>

export function isArchiveRequest(value: string): value is ArchiveRequest {
  return Object.hasOwn(archiveRequests, value)
}
