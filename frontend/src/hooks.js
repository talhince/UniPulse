import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Run `load(signal)` whenever `key` changes. Stale responses are aborted and ignored.
 * `pollMs` refreshes silently while the tab is visible.
 */
export function useAsync(load, key, { pollMs } = {}) {
  const [state, setState] = useState({ key: null, data: null, error: null })
  const [version, setVersion] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    const controller = new AbortController()
    let timer
    const run = async () => {
      try {
        const data = await loadRef.current(controller.signal)
        if (!controller.signal.aborted) setState({ key, data, error: null })
      } catch (error) {
        if (!controller.signal.aborted) {
          // A failed background refresh keeps the data already on screen.
          setState((previous) => ({ key, data: previous.key === key ? previous.data : null, error }))
        }
      }
      if (pollMs && !controller.signal.aborted) timer = setTimeout(tick, pollMs)
    }
    const tick = () => {
      if (document.hidden) timer = setTimeout(tick, pollMs)
      else run()
    }
    run()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [key, version, pollMs])

  const reload = useCallback(() => setVersion((value) => value + 1), [])
  const current = state.key === key
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: !current,
    reload,
  }
}
