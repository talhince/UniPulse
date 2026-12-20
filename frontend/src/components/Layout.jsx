import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { ParticleBackground } from './ParticleBackground.jsx';
import { OrganizerNotices } from './OrganizerNotices.jsx';
import { OrganizerPrivacy } from './OrganizerPrivacy.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { BrandMark, IconClose, IconMenu, IconMoon, IconSun } from './Icons.jsx';

/** Navigation depends on the session state (D3 User Session state machine). */
function useNavItems() {
  const { isStudent, isOrganizer, isAdmin, isLoggedIn } = useAuth();
  const { t } = useLanguage();
  const items = [{ to: '/', label: t('nav.events'), end: true }];
  if (isStudent) items.push({ to: '/my-events', label: t('nav.myEvents') });
  if (isOrganizer) items.push({ to: '/dashboard', label: t('nav.dashboard') });
  if (isAdmin) items.push({ to: '/admin', label: t('nav.admin') });
  else if (isLoggedIn) items.push({ to: '/wordle', label: t('nav.wordle') });
  return items;
}

/** Quiet, one-click TR / EN segmented switch visible directly in the top bar. */
function LanguageSwitch() {
  const { lang, setLang, t } = useLanguage();
  return (
    <div
      role="group"
      aria-label={t('lang.label')}
      className="inline-flex items-center rounded-full border border-rule bg-paper-2/80 p-0.5 text-xs font-semibold tracking-wide"
    >
      {[
        { code: 'tr', label: 'TR', aria: t('lang.switchToTr') },
        { code: 'en', label: 'EN', aria: t('lang.switchToEn') },
      ].map((opt) => {
        const active = lang === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => setLang(opt.code)}
            aria-pressed={active}
            aria-label={opt.aria}
            className={`min-h-7 min-w-8 cursor-pointer rounded-full px-2.5 transition-colors duration-150 ${
              active ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const dark = theme === 'DARK';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`btn btn-quiet btn-sm ${className}`}
      aria-label={dark ? t('theme.toLight') : t('theme.toDark')}
      title={dark ? t('theme.light') : t('theme.dark')}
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
  const { t } = useLanguage();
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
  const roleLabel = t(`role.${role || 'STUDENT'}`);

  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-paper/95 backdrop-blur-[2px]">
      <div className="shell flex h-16 items-center gap-6">
        <Link to="/" className="flex min-h-11 items-center gap-2.5 text-ink sm:-ml-2.5" aria-label={t('nav.homeAria')}>
          <BrandMark size={28} className="shrink-0" />
          <span className="font-serif text-[1.8rem] italic leading-none tracking-tight text-ink">UniPulse</span>
        </Link>

        <nav aria-label={t('nav.mainLabel')} className="hidden flex-1 items-center gap-7 md:flex">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-2 md:flex">
          <LanguageSwitch />
          <ThemeToggle />
          {isLoggedIn ? (
            <>
              <span className="max-w-48 truncate pl-2 text-sm text-ink-2" title={user?.email}>
                {user?.full_name}
                <span className="text-ink-3"> · {roleLabel}</span>
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
                {t('auth.logout')}
              </button>
            </>
          ) : (
            <Link to={loginTarget} className="btn btn-primary btn-sm">
              {t('auth.login')}
            </Link>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1.5 md:hidden">
          <LanguageSwitch />
          <ThemeToggle />
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <IconClose /> : <IconMenu />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-menu" className="animate-fade border-t border-rule bg-paper md:hidden">
          <nav
            aria-label={t('nav.mainLabel')}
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
                    {t('auth.logout')}
                  </button>
                </>
              ) : (
                <Link to={loginTarget} className="btn btn-primary w-full">
                  {t('auth.login')}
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
  const { t } = useLanguage();
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="shell flex flex-col gap-2 py-8 text-sm text-ink-2 sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-serif italic text-ink">UniPulse</span> — {t('app.footer.tagline')}
        </p>
        <p>{t('app.footer.timezone')}</p>
      </div>
    </footer>
  );
}

export default function Layout() {
  const { isOrganizer, isStudent } = useAuth();
  const { t } = useLanguage();
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-paper"
      >
        {t('app.skip')}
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
