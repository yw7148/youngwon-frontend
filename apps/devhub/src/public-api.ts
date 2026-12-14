import { listPublicNotes, type PublicNote } from './generated/public-rest'

export const apiOrigin = import.meta.env.VITE_DEVHUB_API_ORIGIN ??
  (import.meta.env.MODE !== 'development' ? 'https://devhub-api.youngwon.me' : '')

export function publicLink(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    const host = url.hostname.replace(/\.$/, '')
    return url.protocol === 'https:' && !url.username && !url.password && host.includes('.') &&
      !/^\d+(\.\d+){3}$/.test(host) && !/(?:^|\.)(localhost|local|internal|lan|home|test|invalid)$/.test(host) ? url.href : null
  } catch {
    return null
  }
}

export async function getPublicNotes(signal: AbortSignal): Promise<PublicNote[]> {
  const response = await fetch(apiOrigin + listPublicNotes.path, {
    method: listPublicNotes.method,
    signal, cache: 'no-store', credentials: 'omit', redirect: 'error',
  })
  if (response.status !== listPublicNotes.status) throw new Error('공개 메모를 불러오지 못했습니다.')
  // Project the public fields only. Never render unknown response properties.
  const notes: PublicNote[] = await response.json()
  if (!Array.isArray(notes)) throw new Error('공개 메모를 불러오지 못했습니다.')
  return notes.map(({ id, title, memo, link, publishedAt }) => ({
    id, title, memo, link: publicLink(link), publishedAt,
  }))
}
