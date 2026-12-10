import { useCallback, useEffect, useState } from 'react'

export function usePolling<T>(load: ((signal: AbortSignal) => Promise<T>) | null, revision = 0) {
  const [result, setResult] = useState<{ data?: T; error?: unknown }>({})

  useEffect(() => {
    if (!load) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined

    const poll = async () => {
      try {
        const data = await load(controller.signal)
        if (!controller.signal.aborted) setResult({ data })
      } catch (error) {
        if (!controller.signal.aborted) setResult(current => ({ data: current.data, error }))
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 5_000)
      }
    }

    void poll()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [load, revision])

  const update = useCallback((transform: (current: T | undefined) => T | undefined) => {
    setResult(current => ({ ...current, data: transform(current.data) }))
  }, [])
  return { ...result, update }
}
