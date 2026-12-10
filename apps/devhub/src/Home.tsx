import { promisePath, promiseTitle } from './promise-model'

const pullRequest = 'https://github.com/yw7148/youngwon-frontend/pull/31'

export function Home() {
  return (
    <main id="main" tabIndex={-1} className="home">
      <section className="hero" aria-labelledby="intro">
        <div className="eyebrow"><span className="dot" /> DEVELOPMENT NOTES <span className="rule" /></div>
        <h1 id="intro">작은 변경에도,<br/><em>명확한 이유를.</em></h1>
        <p>안녕하세요, 개발자 영원입니다. 실제로 공개한 코드와 글을 바탕으로 어떤 문제를 발견하고, 어떻게 결정했으며, 무엇을 검증했는지 기록합니다.</p>
        <a className="primary-link" href="#featured">대표 작업 읽기 <span aria-hidden="true">↓</span></a>
      </section>
      <section className="home-service" aria-label="AI 서비스">
        <div><span className="eyebrow">NEW / AI SERVICE</span><h2>{promiseTitle}</h2><p>한 줄 아이디어를 AI와 대화하며 사용자에게 약속할 변화와 검증 기준으로 다듬어 보세요.</p></div>
        <a className="primary-link" href={promisePath}>아이디어 발견하기 <span aria-hidden="true">↗</span></a>
      </section>
      <section id="featured" className="featured" aria-labelledby="case-title">
        <div className="section-heading"><span>01 / FEATURED WORK</span><span><time dateTime="2026-12-10">2026.12.10</time> · 병합 완료</span></div>
        <article className="case-card">
          <div className="case-intro">
            <div className="tag">FRONTEND / ASSET DELIVERY</div>
            <h2 id="case-title">프로필 이미지,<br/>변경 없이 전달 경로만 바꾸기</h2>
            <p>포트폴리오의 기존 프로필 이미지를 CDN으로 이전한 작업입니다. 원본을 보존하면서 배포된 화면이 참조하는 주소를 바꿨습니다.</p>
            <a className="case-link" href={pullRequest}>병합된 PR #31 살펴보기 <span aria-hidden="true">↗</span></a>
          </div>
          <div className="case-evidence">
            <p className="evidence-label">VERIFIED / 공개 PR 기록 기준</p>
            <div className="metric"><strong>6.47<span> MB</span></strong><span>검증한 PNG 원본 크기 (6,469,775 B)</span></div>
            <div className="flow" aria-label="기존 운영 이미지와 Git 원본, 새 CDN 응답의 바이트 일치 확인">
              <div><span>01</span> 운영 이미지 · Git 원본</div>
              <div className="flow-line" aria-hidden="true">↓</div>
              <div><span>02</span> SHA-256 비교</div>
              <div className="flow-line" aria-hidden="true">↓</div>
              <div><span>03</span> 새 CDN 응답 · 일치 <b>✓</b></div>
            </div>
          </div>
          <div className="case-details">
            <div><span className="step">01 / PROBLEM</span><h3>문제</h3><p>기존 공개 주소와 화면을 유지하면서 프로필 이미지 전달 경로를 CDN으로 옮겨야 했습니다.</p></div>
            <div><span className="step">02 / DECISION</span><h3>결정</h3><p>한·영 포트폴리오의 이미지 참조만 SHA-256 버전 고정 URL로 교체하고, 원본과 렌더링 방식은 유지했습니다.</p></div>
            <div><span className="step">03 / RESULT</span><h3>결과</h3><p>기존 운영 이미지, Git 원본, CDN 응답의 바이트 일치를 확인했습니다. 새 주소의 HTTP 200과 1년 immutable 캐시 헤더, 빌드·린트 통과도 기록했습니다.</p></div>
          </div>
        </article>
        <p className="source-note">출처: <a href={pullRequest}>공개 변경 내역 및 검증 기록</a>. 운영 배포 후 성능 개선 수치는 주장하지 않습니다.</p>
      </section>
      <section className="explore" aria-label="다른 공개 기록">
        <div><span className="eyebrow">EXPLORE MORE</span><h2>더 알아보기</h2></div>
        <a href="https://youngwon.me/ko"><strong>Portfolio</strong><span>경력과 프로젝트 사례</span><b aria-hidden="true">↗</b></a>
        <a href="https://blog.youngwon.me/"><strong>Blog</strong><span>개발하며 정리한 기술 글</span><b aria-hidden="true">↗</b></a>
      </section>
    </main>
  )
}
