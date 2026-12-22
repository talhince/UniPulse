import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { readJSON, writeJSON } from '../lib/storage.js';

export const MIN_EVENTS_TO_RATE = 5;

const STORAGE_KEY = 'club-ratings';
const CHANGE_EVENT = 'unipulse:club-ratings';

/** Shape in localStorage: { [clubId]: { [userId]: 1|2|3|4|5 } } */
function readAllRatings() {
  const raw = readJSON(STORAGE_KEY, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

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
 * Club ratings (1–5 stars). Enforces:
 * - Only logged-in students can rate.
 * - A student must have attended at least MIN_EVENTS_TO_RATE (5) events in a club to rate it.
 * - One rating per (student, club); re-rating updates the existing score.
 */
export function useClubRatings() {
  const { user, isStudent } = useAuth();
  const userId = isStudent && user?.user_id ? String(user.user_id) : null;
  const [all, setAll] = useState(() => readAllRatings());

  useEffect(() => {
    const sync = () => setAll(readAllRatings());
    const onStorage = (event) => {
      if (event.key === `unipulse:${STORAGE_KEY}`) sync();
    };
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const getSummary = useCallback(
    (clubId) => {
      const clubMap = all[String(clubId)];
      if (!clubMap || typeof clubMap !== 'object') {
        return { average: null, count: 0, myScore: null };
      }
      const scores = Object.values(clubMap).filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);
      const count = scores.length;
      const average = count > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / count) * 10) / 10 : null;
      const myRaw = userId ? clubMap[userId] : null;
      const myScore = Number.isInteger(myRaw) && myRaw >= 1 && myRaw <= 5 ? myRaw : null;
      return { average, count, myScore };
    },
    [all, userId],
  );

  const setRating = useCallback(
    (clubId, score, attendedCount = 0) => {
      if (!userId) return false;
      if (attendedCount < MIN_EVENTS_TO_RATE) return false;
      const next = { ...readAllRatings() };
      const key = String(clubId);
      const clubMap = { ...(next[key] || {}) };
      if (score == null) {
        delete clubMap[userId];
      } else {
        const s = Number(score);
        if (!Number.isInteger(s) || s < 1 || s > 5) return false;
        clubMap[userId] = s;
      }
      if (Object.keys(clubMap).length === 0) delete next[key];
      else next[key] = clubMap;
      writeJSON(STORAGE_KEY, next);
      setAll(next);
      window.dispatchEvent(new Event(CHANGE_EVENT));
      return true;
    },
    [userId],
  );

  return useMemo(() => ({ getSummary, setRating, minEvents: MIN_EVENTS_TO_RATE }), [getSummary, setRating]);
}
