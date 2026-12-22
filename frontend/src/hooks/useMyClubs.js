import { useEffect, useState } from 'react';
import { organizerApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';

/** The clubs the logged-in organizer belongs to; null until known. */
export function useMyClubs() {
  const { isOrganizer } = useAuth();
  const [clubs, setClubs] = useState(null);

  useEffect(() => {
    if (!isOrganizer) {
      setClubs(null);
      return undefined;
    }
    const controller = new AbortController();
    organizerApi
      .myClubs(controller.signal)
      .then(setClubs)
      .catch(() => {});
    return () => controller.abort();
  }, [isOrganizer]);

  return clubs;
}
