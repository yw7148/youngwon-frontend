import { getSummary, labels } from './api'
import { usePolling } from './usePolling'

export function Summary() {
  const { data, error } = usePolling(getSummary)

  return (
    <main>
      <h1>작업 현황</h1>
      {Boolean(error) && <p role="status">작업 현황을 불러오지 못했습니다.</p>}
      {data ? (
        <>
          <dl className="counts" aria-label="상태별 작업 수">
            {Object.entries(data.counts).map(([state, count]) => (
              <div key={state}>
                <dt>{labels[state as keyof typeof labels]}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          <h2>최근 작업</h2>
          {data.recent.length ? (
            <ul className="recent">
              {data.recent.map(task => <li key={task.id}>#{task.id} · {labels[task.state]}</li>)}
            </ul>
          ) : <p>아직 작업이 없습니다.</p>}
        </>
      ) : !error && <p role="status">불러오는 중…</p>}
    </main>
  )
}
