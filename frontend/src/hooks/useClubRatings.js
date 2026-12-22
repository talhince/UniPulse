import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import {
  ensurePublicRatings,
  ensureStudentEngagement,
  getSnapshot,
  saveClubRating,
  subscribe,
} from './clubEngagementStore.js';

export const MIN_EVENTS_TO_RATE = 5;

/**
 * Counts how many non-cancelled events a student has registered for per club_id,
 * using the `upcoming` and `past` lists returned by GET /students/me/events.
 */
export function countAttendedByClub(myEvents) {
  const map = new Map();
  if (!myEvents) return map;
  const seen = new Set();
  for (const ev of [...(myEvents.upcoming ?? []), ...(myEvents.past ?? [])]) {
    if (!ev || ev.is_cancelled || seen.has(ev.event_id)) continue;
    seen.add(ev.event_id);
    map.set(ev.club_id, (map.get(ev.club_id) ?? 0) + 1);
  }
  return map;
}

/**
 * Club ratings (1–5 stars), backed by PostgreSQL via /api/clubs/ratings and
 * /api/clubs/{club_id}/rating. Enforces >= 5 attended events on both client and server.
 */
export function useClubRatings() {
  const { user, isStudent } = useAuth();
  const userId = isStudent ? user?.user_id ?? null : null;
  const [tick, setTick] = useState(0);

  useEffect(() => subscribe(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    ensurePublicRatings();
    ensureStudentEngagement(userId);
  }, [userId]);

  const getSummary = useCallback(
    (clubId) => {
      const id = Number(clubId);
      const snap = getSnapshot();
      const pub = snap.summaries.get(id);
      const myScore = userId ? (snap.myRatings.get(id) ?? null) : null;
      return {
        average: pub?.average ?? null,
        count: pub?.count ?? 0,
        myScore,
      };
    },
    // `tick` forces consumers to read the latest snapshot after store updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, tick],
  );

  const setRating = useCallback(
    (clubId, score, attendedCount = 0) => {
      if (!userId) return Promise.resolve(false);
      if (score != null && attendedCount < MIN_EVENTS_TO_RATE) return Promise.resolve(false);
      return saveClubRating(userId, clubId, score);
    },
    [userId],
  );

  return useMemo(() => ({ getSummary, setRating, minEvents: MIN_EVENTS_TO_RATE }), [getSummary, setRating]);
}
