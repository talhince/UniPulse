/**
 * Small, defensive localStorage helpers. Every key is namespaced with "unipulse:".
 * Storage can be unavailable (private mode, quota), so all access is wrapped.
 */
const PREFIX = 'unipulse:';

export function readJSON(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key, value) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the app keeps working without persistence */
  }
}

export function removeKey(key) {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

// ----------------------------------------------------------------- session (JWT)
// D3 "User Session" state machine: entry/ store JWT on login, cleared on logout or expiry.

const SESSION_KEY = 'session';

/** @returns {{ token: string, role: 'STUDENT'|'ORGANIZER', user: object, expiresAt: number|null } | null} */
export function readSession() {
  const session = readJSON(SESSION_KEY);
  if (!session?.token) return null;
  if (session.expiresAt && session.expiresAt <= Date.now()) return null;
  return session;
}

export function writeSession(session) {
  writeJSON(SESSION_KEY, session);
}

export function clearSession() {
  removeKey(SESSION_KEY);
}

/** Reads the `exp` claim (seconds) from a JWT without verifying it; the server verifies. */
export function tokenExpiry(token) {
  try {
    const payload = token.split('.')[1];
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}
