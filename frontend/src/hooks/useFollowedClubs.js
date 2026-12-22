import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { readJSON, writeJSON } from '../lib/storage.js';

const CHANGE_EVENT = 'unipulse:followed-clubs';
const storageKey = (userId) => `followed-clubs:${userId}`;

function readIds(userId) {
  if (!userId) return [];
  const raw = readJSON(storageKey(userId), []);
  return Array.isArray(raw) ? raw.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
}

/**
 * Student's followed club ids, persisted per user in localStorage and kept in sync
 * across components and browser tabs.
 */
export function useFollowedClubs() {
  const { user, isStudent } = useAuth();
  const userId = isStudent ? user?.user_id : null;
  const [ids, setIds] = useState(() => readIds(userId));

  useEffect(() => {
    setIds(readIds(userId));
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    const sync = () => setIds(readIds(userId));
    const onStorage = (event) => {
      if (event.key === `unipulse:${storageKey(userId)}`) sync();
    };
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [userId]);

  const toggleFollow = useCallback(
    (clubId) => {
      if (!userId) return;
      const numericId = Number(clubId);
      if (!Number.isInteger(numericId) || numericId <= 0) return;
      const current = readIds(userId);
      const next = current.includes(numericId)
        ? current.filter((id) => id !== numericId)
        : [...current, numericId];
      writeJSON(storageKey(userId), next);
      setIds(next);
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [userId],
  );

  const followedSet = useMemo(() => new Set(ids), [ids]);
  const isFollowing = useCallback((clubId) => followedSet.has(Number(clubId)), [followedSet]);

  return {
    followedIds: ids,
    followedSet,
    count: ids.length,
    isFollowing,
    toggleFollow,
  };
}
