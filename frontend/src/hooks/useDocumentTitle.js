import { useEffect } from 'react';

/** Sets the browser tab title, e.g. "My events · UniPulse". */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · UniPulse` : 'UniPulse · Campus club events';
  }, [title]);
}
