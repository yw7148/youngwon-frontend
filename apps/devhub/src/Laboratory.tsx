import { ArrowUpRight, FlaskConical, GitPullRequest, ListChecks, MessageCircle, MousePointer2, Search, Sparkles, UserRound } from 'lucide-react'
import { serverMapPath } from './server-map/path'
import './laboratory.css'

type Experiment = {
  id: 'server-map' | 'ethos' | 'promise' | 'review' | 'browser' | 'serendipity'
  title: string
  description: string
  source?: string
  repositories?: { name: string; url: string }[]
} & (
  | { status: '작업 중' | '검증 중' | '구상 중'; demoUrl?: never }
  | { status: 'Beta'; demoUrl: string }
)

const experiments: Experiment[] = [
  {
    id: 'server-map',
    title: '서버 뒷면',
    status: 'Beta',
    demoUrl: serverMapPath,
    description: 'DevHub, Portfolio, Blog에 공개 요청을 보내고 서버가 연결되는 모습을 따라가요.',
    repositories: [
      { name: 'GitOps', url: 'https://github.com/yw7148/server' },
      { name: 'Terraform', url: 'https://github.com/yw7148/terraform' },
    ],
  },
  {
    id: 'ethos',
    title: 'Ethos',
    status: 'Beta',
    demoUrl: '/lab/ethos',
    description: '가치 구름에서 키워드를 고르고 Ethos AI와 이름을 바꿔 보는 실험.',
  },
  {
    id: 'serendipity',
    title: 'Serendipity',
    status: 'Beta',
    description: '낯선 키워드 사이에서 뜻밖의 연결을 발견하고, 마음에 든 아이디어를 이어가요.',
    demoUrl: '/lab/serendipity',
  },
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
]

function Sketch({ id }: { id: Experiment['id'] }) {
  if (id === 'ethos') return <div className="lab-ethos-cover">
    <span>공개 선택권</span><span>결정의 이유</span><span>직접 경험</span>
  </div>
  if (id === 'server-map') return <svg className="lab-map-cover" viewBox="0 0 204 112" fill="none">
    <path d="M32 57h49l43-38h37M81 57l41 39h43" stroke="#4265c7" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
    <circle cx="82" cy="57" r="5" fill="#3456dd" stroke="white" strokeWidth="2" />
    <g fill="#b4c6ed" stroke="#3d5aa2" strokeWidth="1.5" strokeLinejoin="round">
      <path d="m10 54 22-11 24 11v11L34 76 10 65Z" />
      <path d="m134 18 25-13 25 13v11l-25 12-25-12Z" />
      <path d="m134 89 25-13 25 13v11l-25 12-25-12Z" />
    </g>
    <g fill="#eef4ff" stroke="#3d5aa2" strokeWidth="1.5">
      <path d="m10 54 22-11 24 11-22 11Z" />
      <path d="m134 18 25-13 25 13-25 12Z" />
      <path d="m134 89 25-13 25 13-25 12Z" />
    </g>
    <path d="m26 45 8 4v12l-8-4Zm125-28 8-4 9 4-9 5Zm-1 71 9-5 9 5-9 5Z" fill="#5073e1" />
  </svg>
  if (id === 'serendipity') return <>
    <span className="lab-ser-word">부동산</span>
    <span className="lab-ser-word">철새</span>
    <span className="lab-ser-word">나침반</span>
    <Sparkles className="lab-ser-spark" />
  </>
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

function ExperimentCover({ experiment }: { experiment: Experiment }) {
  const sketch = <div aria-hidden="true" className="lab-sketch"><Sketch id={experiment.id} /></div>

  if (experiment.status === 'Beta') {
    return <a className="lab-cover lab-cover-beta" href={experiment.demoUrl}
      aria-label={`${experiment.title} 베타 체험하기`}>
      {sketch}
      <span className="lab-stamp">Beta · 체험하기 <ArrowUpRight size={14} aria-hidden="true" /></span>
    </a>
  }

  return <div className="lab-cover lab-cover-closed">
    {sketch}
    <span className="lab-tape">체험 준비 중</span>
    <span className="lab-stamp">{experiment.status}</span>
  </div>
}

export function Laboratory() {
  return <section id="lab" className="laboratory" aria-labelledby="laboratory-heading">
    <h2 id="laboratory-heading"><FlaskConical aria-hidden="true" />실험실</h2>
    <p className="lab-intro">직접 써볼 수 있도록 만들고 있는 도구들이에요.</p>
    <ul className="lab-list">
      {experiments.map(experiment =>
        <li key={experiment.id} className={`lab-item lab-${experiment.id}`}>
          <ExperimentCover experiment={experiment} />
          <h3>{experiment.title}</h3>
          <p>{experiment.description}</p>
          {experiment.source && <a className="lab-link" href={experiment.source} aria-label={`${experiment.title} 개발 기록 보기`}>개발 기록 보기 <ArrowUpRight size={15} aria-hidden="true" /></a>}
          {experiment.repositories && <div className="lab-links">
            {experiment.repositories.map(({ name, url }) =>
              <a key={url} className="lab-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} 저장소 (새 창)`}>
                {name} <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            )}
          </div>}
        </li>
      )}
    </ul>
  </section>
}
