import { useEffect, useRef } from 'react';

/**
 * Calls `callback` every `intervalMs` while the tab is visible, and once more
 * when the tab becomes visible again. Used for live participant counts
 * (SRS US-13, D3 "View Live Participant Count") without wasting mobile data
 * on background tabs.
 */
export function usePolling(callback, intervalMs, enabled = true) {
  const saved = useRef(callback);
  saved.current = callback;

  useEffect(() => {
    if (!enabled) return undefined;
    let timer = null;

    const tick = () => {
      if (document.visibilityState === 'visible') saved.current();
    };
    const start = () => {
      clearInterval(timer);
      timer = setInterval(tick, intervalMs);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        saved.current();
        start();
      } else {
        clearInterval(timer);
      }
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs, enabled]);
}
