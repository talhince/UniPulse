/**
 * Shared client cache for server-backed club follows and club ratings.
 * Ensures EventFeed, EventDetails and FollowedClubsDialog share a single request
 * per session and stay instantaneously in sync across components.
 */
import { clubApi } from '../api/services.js';

const listeners = new Set();

const state = {
  ratingsLoaded: false,
  ratingsInFlight: null,
  summaries: new Map(), // clubId -> { average, count }
  loadedUserId: null,
  userInFlight: null,
  followedIds: [],
  myRatings: new Map(), // clubId -> score (1..5)
};

function notify() {
  for (const listener of listeners) listener();
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot() {
  return state;
}

export function ensurePublicRatings() {
  if (state.ratingsLoaded || state.ratingsInFlight) return;
  state.ratingsInFlight = clubApi
    .ratings()
    .then((rows) => {
      const next = new Map();
      for (const row of rows) {
        next.set(Number(row.club_id), { average: row.average, count: row.count });
      }
      state.summaries = next;
      state.ratingsLoaded = true;
      notify();
    })
    .catch(() => {
      /* leave unloaded so the next mount can retry */
    })
    .finally(() => {
      state.ratingsInFlight = null;
    });
}

export function ensureStudentEngagement(userId) {
  if (!userId) {
    if (state.loadedUserId !== null || state.followedIds.length > 0 || state.myRatings.size > 0) {
      state.loadedUserId = null;
      state.userInFlight = null;
      state.followedIds = [];
      state.myRatings = new Map();
      notify();
    }
    return;
  }
  if (state.loadedUserId === userId || state.userInFlight === userId) return;
  state.userInFlight = userId;
  clubApi
    .myEngagement()
    .then((data) => {
      if (state.userInFlight !== userId) return;
      state.loadedUserId = userId;
      state.followedIds = Array.isArray(data?.followed_club_ids) ? data.followed_club_ids.map(Number) : [];
      const nextRatings = new Map();
      for (const item of data?.ratings ?? []) {
        nextRatings.set(Number(item.club_id), Number(item.score));
      }
      state.myRatings = nextRatings;
      notify();
    })
    .catch(() => {
      /* allow retry on next mount */
    })
    .finally(() => {
      if (state.userInFlight === userId) state.userInFlight = null;
    });
}

export async function toggleClubFollow(userId, clubId) {
  if (!userId) return false;
  const id = Number(clubId);
  if (!Number.isInteger(id) || id <= 0) return false;

  const wasFollowing = state.followedIds.includes(id);
  const previous = state.followedIds;
  state.followedIds = wasFollowing ? previous.filter((x) => x !== id) : [...previous, id];
  notify();

  try {
    if (wasFollowing) await clubApi.unfollow(id);
    else await clubApi.follow(id);
    return true;
  } catch {
    // Roll back on server/network error.
    state.followedIds = previous;
    notify();
    return false;
  }
}

export async function saveClubRating(userId, clubId, score) {
  if (!userId) return false;
  const id = Number(clubId);
  if (!Number.isInteger(id) || id <= 0) return false;

  const prevMy = new Map(state.myRatings);
  const prevSummaries = new Map(state.summaries);

  // Optimistic local feedback for my_score.
  const nextMy = new Map(state.myRatings);
  if (score == null) nextMy.delete(id);
  else nextMy.set(id, Number(score));
  state.myRatings = nextMy;
  notify();

  try {
    const res = score == null ? await clubApi.unrate(id) : await clubApi.rate(id, Number(score));
    const updatedSummaries = new Map(state.summaries);
    if (res.count > 0 && res.average != null) {
      updatedSummaries.set(id, { average: res.average, count: res.count });
    } else {
      updatedSummaries.delete(id);
    }
    state.summaries = updatedSummaries;

    const confirmedMy = new Map(state.myRatings);
    if (res.my_score == null) confirmedMy.delete(id);
    else confirmedMy.set(id, res.my_score);
    state.myRatings = confirmedMy;
    notify();
    return true;
  } catch {
    state.myRatings = prevMy;
    state.summaries = prevSummaries;
    notify();
    return false;
  }
}
