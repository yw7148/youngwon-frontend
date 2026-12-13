import type { WorkroomAccess } from '../src/workroom-session'
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { markThreadRead } from './api'
import type { WorkshopThread, WorkshopUnread } from './workshop-contract'
import type { TaskId } from '../src/api-contract'

const dwellMs = 450
const retryMs = 2_000

function active(dialog: HTMLDialogElement) {
  return dialog.matches(':modal') && document.visibilityState === 'visible' && document.hasFocus()
}

function visibleLines(text: HTMLElement, dialog: HTMLDialogElement) {
  const viewport = window.visualViewport
  const clip = dialog.getBoundingClientRect()
  const sticky = dialog.querySelector('.detail-top')?.getBoundingClientRect()
  const top = Math.max(clip.top, sticky?.bottom ?? 0, viewport?.offsetTop ?? 0)
  const bottom = Math.min(clip.bottom, (viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight))
  const left = Math.max(clip.left, viewport?.offsetLeft ?? 0)
  const right = Math.min(clip.right, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? innerWidth))
  const bounds = text.getBoundingClientRect()
  if (bounds.bottom <= top || bounds.top >= bottom) return { visible: [], count: 0, layout: '' }
  const range = document.createRange()
  range.selectNodeContents(text)
  const lines = Array.from(range.getClientRects()).filter(line => line.width > 0 && line.height > 0)
  const visible: number[] = []
  lines.forEach((line, index) => {
    if (line.top < top || line.bottom > bottom || line.left < left || line.right > right) return
    if (text.contains(document.elementFromPoint(line.left + line.width / 2, line.top + line.height / 2))) visible.push(index)
  })
  return { visible, count: lines.length, layout: text.clientWidth + ':' + lines.length }
}

export function useOpinionRead({ root, thread, access, note, didRead, onError }: {
  root: RefObject<HTMLElement | null>; thread?: WorkshopThread; access: WorkroomAccess; note: TaskId
  didRead: (state: WorkshopUnread) => void; onError: (error: unknown) => string
}) {
  const entered = useRef(false)
  const acknowledged = useRef(new Set<string>())
  const exposure = useRef(new Map<string, { layout: string; lines: Set<number> }>())
  const sending = useRef(false)
  const nextRetry = useRef(0)
  const mounted = useRef(false)
  const [readError, setReadError] = useState('')
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const section = root.current
    const dialog = section?.closest('dialog')
    if (!section || !dialog || !thread) return
    const unreadIds = thread.unreadMessageIds ?? []
    const opinions = new Map(Array.from(section.querySelectorAll<HTMLLIElement>('[data-opinion-id]'),
      opinion => [opinion.dataset.opinionId, opinion]))
    const pending = unreadIds.filter(id => opinions.has(id) && !acknowledged.current.has(id))
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false

    function schedule(delay = dwellMs) {
      clearTimeout(timer)
      if (stopped || !dialog || !active(dialog)) return
      if (!entered.current) {
        entered.current = true
        const first = opinions.get(thread?.firstUnreadMessageId ?? '')
        first?.focus({ preventScroll: true })
        first?.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
      if (pending.length) timer = setTimeout(() => void observe(), Math.max(delay, nextRetry.current - Date.now()))
    }

    async function observe() {
      if (!dialog || !active(dialog)) return
      if (sending.current) { schedule(); return }
      const visibleUnread: string[] = []
      for (const id of pending) {
        if (acknowledged.current.has(id)) continue
        const body = opinions.get(id)?.querySelector('p')
        if (!body) continue
        const { visible, count, layout } = visibleLines(body, dialog)
        if (!visible.length) continue
        let progress = exposure.current.get(id)
        if (!progress || progress.layout !== layout) {
          progress = { layout, lines: new Set() }
          exposure.current.set(id, progress)
        }
        visible.forEach(line => progress.lines.add(line))
        if (progress.lines.size === count) visibleUnread.push(id)
        if (visibleUnread.length === 512) break
      }
      if (!visibleUnread.length || !active(dialog)) return
      sending.current = true
      try {
        const unread = await markThreadRead(access, note, visibleUnread)
        visibleUnread.forEach(id => {
          acknowledged.current.add(id)
          exposure.current.delete(id)
        })
        nextRetry.current = 0
        if (mounted.current) setReadError('')
        didRead(unread)
      } catch (error) {
        nextRetry.current = Date.now() + retryMs
        if (mounted.current) setReadError(onError(error))
        schedule(retryMs)
      } finally { sending.current = false }
    }

    const changed = () => schedule()
    const events: [EventTarget, string][] = [
      [dialog, 'scroll'], [document, 'visibilitychange'], [window, 'focus'], [window, 'blur'], [window, 'resize'],
    ]
    if (window.visualViewport) events.push([window.visualViewport, 'resize'], [window.visualViewport, 'scroll'])
    events.forEach(([target, event]) => target.addEventListener(event, changed, { passive: true }))
    schedule()
    return () => {
      stopped = true
      clearTimeout(timer)
      events.forEach(([target, event]) => target.removeEventListener(event, changed))
    }
  }, [root, thread, access, note, didRead, onError])
  return readError
}
