import { Link, Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';

/**
 * Route guard. Visitors go to the login page (and come back afterwards);
 * a logged-in user with the wrong role sees a short explanation.
 * The backend enforces the same rules (STUDENT_ONLY / ORGANIZER_ONLY).
 */
export function RequireAuth({ role, children }) {
  const { isLoggedIn, isStudent, role: currentRole } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  if (!isLoggedIn) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  const allowed = [role].flat().includes(currentRole) || (role === 'STUDENT' && isStudent);
  if (role && !allowed) {
    const forStudents = role === 'STUDENT';
    return (
      <section className="shell py-20">
        <h1 className="text-4xl">{forStudents ? t('guard.studentTitle') : t('guard.organizerTitle')}</h1>
        <p className="mt-4 max-w-xl text-ink-2">
          {forStudents ? t('guard.studentBody') : t('guard.organizerBody')}
        </p>
        <Link to={forStudents ? '/dashboard' : '/'} className="btn btn-secondary mt-8">
          {forStudents ? t('guard.goDashboard') : t('guard.browseEvents')}
        </Link>
      </section>
    );
  }

  return children;
}
