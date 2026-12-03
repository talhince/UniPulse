import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth'
import { ThemeToggle } from '../theme'
import { Alert } from './ui'

const navClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${
    isActive
      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
  }`

export default function Layout() {
  const { user, isStudent, isOrganizer, expired, logout } = useAuth()
  const location = useLocation()

  // A deliberate logout starts over on the home page: a full load drops every trace of the
  // previous user, including the "return to this page after login" state.
  const signOut = () => {
    logout()
    window.location.replace('/')
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400">UniPulse</Link>
          <nav className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto" aria-label="Ana menü">
            <NavLink to="/" end className={navClass}>Etkinlikler</NavLink>
            {isStudent && <NavLink to="/my-events" className={navClass}>Etkinliklerim</NavLink>}
            {isOrganizer && <NavLink to="/dashboard" className={navClass}>Kulüp Paneli</NavLink>}
            <NavLink to="/wordle" className={navClass}>Wordle</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {user ? (
              <>
                <span className="muted hidden md:inline">{user.full_name}</span>
                <button type="button" className="btn-secondary" onClick={signOut}>Çıkış</button>
              </>
            ) : (
              <Link to="/login" state={{ from: location.pathname + location.search }} className="btn-primary">
                Giriş / Kayıt
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        {expired && <Alert type="info" className="mb-6">Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.</Alert>}
        <Outlet />
      </main>
    </div>
  )
}
