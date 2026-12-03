import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, setSessionExpiredHandler, setToken } from './api'

const STORAGE_KEY = 'unipulse.session'
const AuthContext = createContext(null)

function loadSession() {
  try {
    const session = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return session?.access_token && session?.user ? session : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => {
    const saved = loadSession()
    setToken(saved?.access_token ?? null) // before any child effect fires a request
    return saved
  })
  const [expired, setExpired] = useState(false)

  const apply = useCallback((next) => {
    setToken(next?.access_token ?? null)
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    else localStorage.removeItem(STORAGE_KEY)
    setSession(next)
  }, [])

  useEffect(() => {
    setSessionExpiredHandler(() => {
      apply(null)
      setExpired(true)
    })
  }, [apply])

  // Keep tabs consistent: logging in or out elsewhere applies here too.
  useEffect(() => {
    const sync = (event) => {
      if (event.key !== STORAGE_KEY) return
      const next = loadSession()
      setToken(next?.access_token ?? null)
      setSession(next)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      isStudent: session?.user.role === 'STUDENT',
      isOrganizer: session?.user.role === 'ORGANIZER',
      expired,
      async login(email, password) {
        const result = await api.login({ email, password })
        setExpired(false)
        apply({ access_token: result.access_token, user: { ...result.user, role: result.role } })
      },
      logout() {
        setExpired(false)
        apply(null)
      },
    }),
    [session, expired, apply],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
