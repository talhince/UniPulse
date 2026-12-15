import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { ParticleBackground } from './ParticleBackground.jsx';
import { OrganizerNotices } from './OrganizerNotices.jsx';
import { OrganizerPrivacy } from './OrganizerPrivacy.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { IconClose, IconMenu, IconMoon, IconSun } from './Icons.jsx';

/** Navigation depends on the session state (D3 User Session state machine). */
function useNavItems() {
  const { isStudent, isOrganizer, isAdmin, isLoggedIn } = useAuth();
  const items = [{ to: '/', label: 'Events', end: true }];
  if (isStudent) items.push({ to: '/my-events', label: 'My events' });
  if (isOrganizer) items.push({ to: '/dashboard', label: 'Club dashboard' });
  if (isAdmin) items.push({ to: '/admin', label: 'Admin panel' });
  else if (isLoggedIn) items.push({ to: '/wordle', label: 'Wordle' });
  return items;
}

function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'DARK';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`btn btn-quiet btn-sm ${className}`}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={dark ? 'Light theme' : 'Dark theme'}
    >
      {dark ? <IconSun /> : <IconMoon />}
    </button>
  );
}

const navClass = ({ isActive }) =>
  `relative py-1 text-[0.95rem] font-medium transition-colors ${
    isActive ? 'text-ink after:absolute after:inset-x-0 after:-bottom-[1.15rem] after:h-0.5 after:bg-accent' : 'text-ink-2 hover:text-ink'
  }`;

function Header() {
  const { isLoggedIn, user, role, logout } = useAuth();
  const items = useNavItems();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the mobile menu after navigating, and on Escape.
  useEffect(() => setMenuOpen(false), [location.pathname, location.search]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event) => event.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  // A full load, not navigate(): otherwise the route guard of the page being left redirects
  // to /login?next=... first, and the next user to log in would be sent to that page.
  const onLogout = () => {
    logout();
    window.location.replace('/');
  };

  const loginTarget = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;

  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-paper/95 backdrop-blur-[2px]">
      <div className="shell flex h-16 items-center gap-6">
        <Link to="/" className="flex min-h-11 items-center gap-2" aria-label="UniPulse, all events">
          <span className="font-serif text-[1.6rem] italic leading-none tracking-tight text-ink">UniPulse</span>
        </Link>

        <nav aria-label="Main" className="hidden flex-1 items-center gap-7 md:flex">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-2 md:flex">
          <ThemeToggle />
          {isLoggedIn ? (
            <>
              <span className="max-w-48 truncate pl-2 text-sm text-ink-2" title={user?.email}>
                {user?.full_name}
                <span className="text-ink-3"> · {{ ORGANIZER: 'Organizer', ADMIN: 'SKS admin' }[role] ?? 'Student'}</span>
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
                Log out
              </button>
            </>
          ) : (
            <Link to={loginTarget} className="btn btn-primary btn-sm">
              Log in
            </Link>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <IconClose /> : <IconMenu />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-menu" className="animate-fade border-t border-rule bg-paper md:hidden">
          <nav
            aria-label="Main"
            className="shell flex flex-col py-3"
            onClick={(event) => event.target.closest('a') && setMenuOpen(false)}
          >
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `border-b border-rule py-3 text-lg ${isActive ? 'font-semibold text-ink' : 'text-ink-2'}`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <div className="flex items-center justify-between gap-4 py-4">
              {isLoggedIn ? (
                <>
                  <span className="truncate text-sm text-ink-2">{user?.full_name}</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
                    Log out
                  </button>
                </>
              ) : (
                <Link to={loginTarget} className="btn btn-primary w-full">
                  Log in
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="shell flex flex-col gap-2 py-8 text-sm text-ink-2 sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-serif italic text-ink">UniPulse</span> — every campus club event, in one place.
        </p>
        <p>Times are shown in campus time (Istanbul).</p>
      </div>
    </footer>
  );
}

export default function Layout() {
  const { isOrganizer, isStudent } = useAuth();
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>
      <ParticleBackground />
      {isOrganizer && <OrganizerNotices />}
      {isOrganizer && isStudent && <OrganizerPrivacy />}
      <Header />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
