export type Service = 'devhub' | 'portfolio' | 'blog'

export const requests = {
  devhub: { url: 'https://devhub-api.youngwon.me/api/public/notes', method: 'HEAD' },
  portfolio: { url: 'https://portfolio-api.youngwon.me/api/v1/projects', method: 'GET' },
  blog: { url: 'https://blog.youngwon.me/rss.xml', method: 'GET' },
} as const

type Outcome = 'ok' | 'http' | 'format' | 'timeout' | 'network' | 'probe'

export type Observation = {
  outcome: Outcome
  status: number | null
  durationMs: number
  checkedAt: string
  scope: 'browser' | 'server' | 'connection'
}

export function usesBrowser(service: Service) {
  return service === 'devhub' && location.origin === 'https://devhub.youngwon.me'
}

export async function measure(service: Service, cancelled: AbortSignal): Promise<Observation | null> {
  const direct = usesBrowser(service)
  const timeout = AbortSignal.timeout(direct ? 5000 : 7500)
  const signal = AbortSignal.any([cancelled, timeout])
  const started = performance.now()
  const observation = (outcome: Outcome, status: number | null = null): Observation => ({
    outcome, status, durationMs: Math.round(performance.now() - started), checkedAt: new Date().toISOString(),
    scope: direct ? 'browser' : 'connection',
  })

  try {
    const response = await fetch(direct ? requests[service].url : '/api/server-map?service=' + service, {
      method: direct ? requests[service].method : 'GET',
      signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
    })
    if (direct) {
      const isJson = /^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')
      return observation(!response.ok ? 'http' : isJson ? 'ok' : 'format', response.status)
    }

    if (!response.ok) return observation('probe', response.status)
    const report = await response.json()
    if (
      !report || !['ok', 'http', 'format', 'timeout', 'network'].includes(report.outcome) ||
      !(report.status === null || (Number.isInteger(report.status) && report.status >= 100 && report.status <= 599)) ||
      !Number.isFinite(report.durationMs) || report.durationMs < 0 ||
      typeof report.checkedAt !== 'string' || !Number.isFinite(Date.parse(report.checkedAt))
    ) return observation('probe')
    return {
      outcome: report.outcome,
      status: report.status,
      durationMs: report.durationMs,
      checkedAt: report.checkedAt,
      scope: 'server',
    }
  } catch {
    if (cancelled.aborted) return null
    return observation(timeout.aborted ? 'timeout' : direct ? 'network' : 'probe')
  }
}
