import { useCallback } from 'react'
import { ApiError, getSummary, labels } from './api'
import { usePolling } from './usePolling'

export function Summary({ token, logout }: { token: string; logout: () => void }) {
  const load = useCallback((signal: AbortSignal) => getSummary(token, signal).catch(error => {
    if (!signal.aborted && error instanceof ApiError && [401, 403].includes(error.status)) logout()
    throw error
  }), [token, logout])
  const { data, error } = usePolling(load)

  return (
    <section aria-label="작업 현황">
      <h2>작업 현황</h2>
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
          <h3>최근 작업</h3>
          {data.recent.length ? (
            <ul className="recent">
              {data.recent.map(task => <li key={task.id}>#{task.id} · {labels[task.state]}</li>)}
            </ul>
          ) : <p>아직 작업이 없습니다.</p>}
        </>
      ) : !error && <p role="status">불러오는 중…</p>}
    </section>
  )
}
