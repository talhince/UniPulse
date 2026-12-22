import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import {
  ensureStudentEngagement,
  getSnapshot,
  subscribe,
  toggleClubFollow,
} from './clubEngagementStore.js';

/**
 * Student's followed club ids, backed by PostgreSQL via /api/students/me/clubs
 * and /api/clubs/{club_id}/follow so follows persist across all devices.
 */
export function useFollowedClubs() {
  const { user, isStudent } = useAuth();
  const userId = isStudent ? user?.user_id ?? null : null;
  const [, setTick] = useState(0);

  useEffect(() => subscribe(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    ensureStudentEngagement(userId);
  }, [userId]);

  const ids = userId ? getSnapshot().followedIds : [];
  const followedSet = useMemo(() => new Set(ids), [ids]);
  const isFollowing = useCallback((clubId) => followedSet.has(Number(clubId)), [followedSet]);
  const toggleFollow = useCallback((clubId) => toggleClubFollow(userId, clubId), [userId]);

  return {
    followedIds: ids,
    followedSet,
    count: ids.length,
    isFollowing,
    toggleFollow,
  };
}
