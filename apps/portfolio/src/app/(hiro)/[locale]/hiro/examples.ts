export const examples = {
  ko: [
    {
      name: "백엔드 엔지니어",
      resume: `오빗카트 · 백엔드 엔지니어
Kotlin과 Spring으로 결제 승인 API를 개발하고 PostgreSQL에 멱등 키를 적용했습니다.
슬로우 쿼리를 추적하고 인덱스를 재설계해 결제 API의 p95 응답 시간을 420ms에서 170ms로 줄였습니다.
Grafana 대시보드와 알림을 구축하고 결제 장애의 재발 방지 작업을 진행했습니다.
GitHub Actions로 통합 테스트와 스테이징 배포를 자동화했습니다.`,
      requirements: `Kotlin 또는 Java 기반 결제 API 개발
PostgreSQL 쿼리 성능 최적화
운영 장애 대응과 모니터링
Kubernetes 프로덕션 운영`,
    },
    {
      name: "프로덕트 디자이너",
      resume: `픽셀하버 · 프로덕트 디자이너
신규 사용자의 가입 흐름을 재설계하기 위해 고객 12명을 인터뷰하고 이탈 구간을 분석했습니다.
Figma에서 프로토타입을 제작하고 엔지니어와 협업해 키보드 접근성과 오류 메시지를 개선했습니다.
두 온보딩 흐름을 A/B 실험으로 비교해 첫 작업 완료율을 16% 높였습니다.
디자인 시스템의 입력 컴포넌트와 문서 관리를 담당했습니다.`,
      requirements: `고객 인터뷰 기반 온보딩 개선
접근성을 고려한 UI 설계와 엔지니어 협업
A/B 실험의 설계와 결과 측정
모바일 네이티브 앱 출시 경험`,
    },
    {
      name: "데이터 분석가",
      resume: `모스앤코 · 데이터 분석가
SQL과 dbt로 배송 이벤트를 정제하고 중복 이벤트 검증 테스트를 작성했습니다.
고객지원팀과 지표를 정의해 Looker 대시보드를 구축하고 주간 배송 지연을 공유했습니다.
배송 정책 실험에서 표본을 나누고 Python으로 예외 주문의 영향을 분석했습니다.
이상치 알림 기준을 문서화하고 새로운 지표를 검토하는 회의를 진행했습니다.`,
      requirements: `SQL과 dbt 데이터 모델링
운영 지표 정의 및 대시보드 구축
Python 기반 실험 결과 분석
실시간 스트리밍 파이프라인 운영`,
    },
  ],
  en: [
    {
      name: "Backend engineer",
      resume: `Orbit Cart · Backend engineer
Built a payment authorization API with Kotlin and Spring and added idempotency keys in PostgreSQL.
Traced slow queries and redesigned indexes, cutting API p95 response time from 420ms to 170ms.
Built Grafana dashboards and alerts and followed up on payment incidents to prevent recurrence.
Automated integration tests and staging deployment with GitHub Actions.`,
      requirements: `Payment API development with Kotlin or Java
PostgreSQL query performance optimization
Production incident response and monitoring
Operating Kubernetes in production`,
    },
    {
      name: "Product designer",
      resume: `Pixel Harbor · Product designer
Interviewed 12 customers and analyzed drop-offs to redesign new user onboarding.
Created Figma prototypes and collaborated with engineers to improve keyboard accessibility and error messages.
Ran an A/B experiment comparing two onboarding flows, improving first-task completion by 16%.
Owned the input components and documentation in the design system.`,
      requirements: `Customer interviews to improve onboarding
Accessible UI design and engineering collaboration
A/B experiment design and measurement
Launching a native mobile app`,
    },
    {
      name: "Data analyst",
      resume: `Moss & Co. · Data analyst
Cleaned delivery events with SQL and dbt and wrote tests for duplicate events.
Defined metrics with customer support and built a Looker dashboard to report weekly delivery delays.
Split samples for a delivery policy experiment and used Python to analyze exceptional orders.
Documented anomaly alert thresholds and led metric reviews.`,
      requirements: `Data modeling with SQL and dbt
Defining operational metrics and building dashboards
Experiment analysis with Python
Running a real-time streaming pipeline`,
    },
  ],
};
