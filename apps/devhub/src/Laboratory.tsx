import { ArrowUpRight, FlaskConical, GitPullRequest, ListChecks, MessageCircle, MousePointer2, Search, UserRound } from 'lucide-react'
import './laboratory.css'

const experiments = [
  {
    id: 'promise',
    title: '사용자에게 뭘 제공할까?',
    status: '작업 중',
    description: '아이디어 한 줄에서 시작해, AI의 질문에 답하며 누구의 어떤 문제를 풀지 다듬는 도구.',
    source: 'https://github.com/yw7148/youngwon-frontend/pull/36',
  },
  {
    id: 'review',
    title: '이 PR, 어디까지 볼까?',
    status: '검증 중',
    description: '코드 변경이 기존 사용자에게 미칠 영향을 살펴보고, 리뷰할 지점과 그 이유를 짚어 주는 도구.',
    source: 'https://github.com/yw7148/pr-risk-lens/pull/1',
  },
  {
    id: 'browser',
    title: '사용자처럼 테스트하기',
    status: '구상 중',
    description: 'AI가 사용자 역할을 맡아 브라우저를 탐색하고, 반복해서 확인할 동작을 찾아내는 실험.',
  },
] as const

function Sketch({ id }: { id: typeof experiments[number]['id'] }) {
  if (id === 'promise') return <>
    <span className="lab-slip lab-question"><MessageCircle />누구를 위한 걸까?</span>
    <span className="lab-slip lab-answer"><UserRound />내 아이디어는…</span>
  </>
  if (id === 'review') return <>
    <span className="lab-slip lab-diff"><GitPullRequest /><i /><i /><i /></span>
    <Search className="lab-lens" />
  </>
  return <>
    <span className="lab-slip lab-window"><i /><ListChecks /></span>
    <MousePointer2 className="lab-pointer" />
  </>
}

export function Laboratory() {
  return <section id="lab" className="laboratory" aria-labelledby="laboratory-heading">
    <h2 id="laboratory-heading"><FlaskConical aria-hidden="true" />실험실</h2>
    <p className="lab-intro">직접 써볼 수 있도록 만들고 있는 도구들이에요.</p>
    <ul className="lab-list">
      {experiments.map(experiment =>
        <li key={experiment.id} className={`lab-item lab-${experiment.id}`}>
          <div className="lab-cover">
            <div aria-hidden="true" className="lab-sketch"><Sketch id={experiment.id} /></div>
            <span className="lab-stamp">{experiment.status}</span>
          </div>
          <h3>{experiment.title}</h3>
          <p>{experiment.description}</p>
          {'source' in experiment && <a href={experiment.source} aria-label={`${experiment.title} 개발 기록 보기`}>개발 기록 보기 <ArrowUpRight size={15} aria-hidden="true" /></a>}
        </li>
      )}
    </ul>
  </section>
}
