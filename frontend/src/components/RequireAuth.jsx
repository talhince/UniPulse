import { Link, Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Route guard. Visitors go to the login page (and come back afterwards);
 * a logged-in user with the wrong role sees a short explanation.
 * The backend enforces the same rules (STUDENT_ONLY / ORGANIZER_ONLY).
 */
export function RequireAuth({ role, children }) {
  const { isLoggedIn, isStudent, role: currentRole } = useAuth();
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
        <h1 className="text-4xl">{forStudents ? 'For student accounts' : 'For club organizers'}</h1>
        <p className="mt-4 max-w-xl text-ink-2">
          {forStudents
            ? 'This page lists the events a student has registered for. Organizer accounts manage their events from the club dashboard.'
            : 'Only club organizers can manage events. Organizer accounts are created by the UniPulse team for each club.'}
        </p>
        <Link to={forStudents ? '/dashboard' : '/'} className="btn btn-secondary mt-8">
          {forStudents ? 'Go to the club dashboard' : 'Browse events'}
        </Link>
      </section>
    );
  }

  return children;
}
