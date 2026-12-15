/**
 * Session state (D3 "User Session" state machine):
 *   LoggedOut --login as student/organizer [valid]--> LoggedInStudent / LoggedInOrganizer (store JWT)
 *   LoggedIn* --logout or [token expired]--> LoggedOut
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/services.js';
import { ApiError, setUnauthorizedHandler } from '../api/client.js';
import { clearSession, readSession, tokenExpiry, writeSession } from '../lib/storage.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => readSession());
  // Set when the session ends on its own, so the login page can explain why.
  const [endedReason, setEndedReason] = useState(null);

  const logout = useCallback((reason = null) => {
    clearSession();
    setSession(null);
    setEndedReason(reason);
  }, []);

  /**
   * Logs in and checks the account type the user picked on the login form
   * (D3 activity "Register & Log In": choose Student or Organizer, then enter email + password).
   */
  const login = useCallback(async ({ email, password, expectedRole }) => {
    const data = await authApi.login({ email, password });
    // An organizer who is also a student may pick "Student" on the login form.
    const asStudent = expectedRole === 'STUDENT' && data.user.is_student;
    if (expectedRole && data.role !== expectedRole && !asStudent) {
      throw new ApiError(403, 'ROLE_MISMATCH', '', { expectedRole, actualRole: data.role });
    }
    const next = {
      token: data.access_token,
      role: data.role,
      user: data.user,
      expiresAt: tokenExpiry(data.access_token),
    };
    writeSession(next);
    setSession(next);
    setEndedReason(null);
    return next;
  }, []);

  // Any 401 on an authenticated request ends the session (expired or invalid token).
  useEffect(() => {
    setUnauthorizedHandler(() => logout('expired'));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Log out exactly when the JWT expires, even if the user is idle.
  useEffect(() => {
    if (!session?.expiresAt) return undefined;
    const remaining = session.expiresAt - Date.now();
    if (remaining <= 0) {
      logout('expired');
      return undefined;
    }
    // setTimeout is capped at ~24.8 days; tokens here live for an hour.
    const timer = setTimeout(() => logout('expired'), Math.min(remaining, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [session, logout]);

  // Keep several open tabs in sync (logging out in one tab logs out all of them).
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key === 'unipulse:session') setSession(readSession());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      role: session?.role ?? null,
      // May attend events: students, and organizers SKS has marked as also being students.
      isStudent: session?.role === 'STUDENT' || Boolean(session?.user?.is_student),
      isOrganizer: session?.role === 'ORGANIZER',
      isAdmin: session?.role === 'ADMIN',
      isLoggedIn: Boolean(session),
      endedReason,
      clearEndedReason: () => setEndedReason(null),
      login,
      logout,
    }),
    [session, endedReason, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
