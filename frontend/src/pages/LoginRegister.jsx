import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { authApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Field } from '../components/Field.jsx';
import { Notice } from '../components/Notice.jsx';
import { PrivacyNotice } from '../components/PrivacyNotice.jsx';
import { IconCheck } from '../components/Icons.jsx';
import { errorMessage, fieldErrors } from '../lib/errors.js';
import { focusFirstInvalid } from '../lib/focusInvalid.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/* Password rule from the SRS/D3 and backend security.py: an uppercase letter, a lowercase letter and a number. */
const PASSWORD_RULES = [
  { id: 'upper', label: 'One uppercase letter', test: (v) => /[A-Z]/.test(v) },
  { id: 'lower', label: 'One lowercase letter', test: (v) => /[a-z]/.test(v) },
  { id: 'digit', label: 'One number', test: (v) => /\d/.test(v) },
];
const MAX_PASSWORD_BYTES = 72; // bcrypt limit enforced by the backend
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const byteLength = (value) => new TextEncoder().encode(value).length;

/** Only allow in-app redirects after login (no open redirects). */
function safeNext(value) {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

export default function LoginRegister() {
  const [params, setParams] = useSearchParams();
  const mode = params.get('mode') === 'register' ? 'register' : 'login';
  const next = safeNext(params.get('next'));
  const { isLoggedIn, role, endedReason, clearEndedReason } = useAuth();
  const [registeredEmail, setRegisteredEmail] = useState(null);

  useDocumentTitle(mode === 'register' ? 'Create an account' : 'Log in');

  const switchMode = (nextMode) => {
    const copy = new URLSearchParams(params);
    if (nextMode === 'register') copy.set('mode', 'register');
    else copy.delete('mode');
    setParams(copy, { replace: true });
  };

  // Already logged in: go where the user was heading.
  const home = { ORGANIZER: '/dashboard', ADMIN: '/admin' }[role] ?? '/';
  if (isLoggedIn) return <Navigate to={next || home} replace />;

  return (
    <div className="shell grid gap-12 py-12 md:grid-cols-[1fr_minmax(0,27rem)] md:gap-16 md:py-20 lg:gap-24">
      {/* Quiet editorial side: what UniPulse is, in a sentence or two. */}
      <section className="order-2 md:order-1 md:pt-6">
        <h1 className="max-w-lg text-balance text-[2.6rem] leading-[1.05] sm:text-5xl lg:text-[3.6rem]">
          Every club event on campus, <em className="text-accent">in one quiet place.</em>
        </h1>
        <p className="mt-6 max-w-md text-pretty text-lg text-ink-2">
          No more digging through group chats and posters. Find what’s on, save your spot and keep it in your
          calendar.
        </p>
        <dl className="mt-10 grid max-w-md gap-5 border-t border-rule pt-8 text-[0.95rem]">
          <div className="grid grid-cols-[6.5rem_1fr] gap-4">
            <dt className="font-semibold">Students</dt>
            <dd className="text-ink-2">Browse and filter events, attend, add them to Google Calendar, play the daily Wordle.</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-4">
            <dt className="font-semibold">Organizers</dt>
            <dd className="text-ink-2">Publish and edit your club’s events and follow attendance live.</dd>
          </div>
        </dl>
        <Link to="/" className="link mt-8 inline-flex min-h-11 items-center text-[0.95rem]">
          Browse events without an account
        </Link>
      </section>

      <section className="order-1 md:order-2" aria-label="Account">
        <div className="rounded-lg border border-rule bg-paper-2/60 p-6 sm:p-8">
          <div role="tablist" aria-label="Account" className="mb-7 flex border-b border-rule">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className="tab"
              onClick={() => switchMode('login')}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className="tab"
              onClick={() => switchMode('register')}
            >
              Create account
            </button>
          </div>

          {/* Both stay mounted so switching tabs keeps what was typed. */}
          <div hidden={mode !== 'login'}>
            <LoginForm
              next={next}
              initialEmail={registeredEmail}
              justRegistered={Boolean(registeredEmail)}
              sessionExpired={endedReason === 'expired'}
              onDismissExpired={clearEndedReason}
            />
          </div>
          <div hidden={mode !== 'register'}>
            <RegisterForm
              onRegistered={(email) => {
                setRegisteredEmail(email);
                switchMode('login');
              }}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------------------------ login

function LoginForm({ next, initialEmail, justRegistered, sessionExpired, onDismissExpired }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  // D3: "Choose Student or Organizer and enter email + password".
  const [accountType, setAccountType] = useState('STUDENT');
  const [email, setEmail] = useState(initialEmail || '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [suggestedRole, setSuggestedRole] = useState(null);
  const formRef = useRef(null);

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  const logIn = async (expectedRole) => {
    setBusy(true);
    setSuggestedRole(null);
    setFormError(null);
    try {
      const session = await login({ email: email.trim(), password, expectedRole });
      // D3: students "see the event feed"; organizers open their club dashboard.
      const toDashboard = session.role === 'ORGANIZER' && expectedRole !== 'STUDENT';
      navigate(next || (toDashboard ? '/dashboard' : '/'), { replace: true });
    } catch (error) {
      if (error.code === 'ROLE_MISMATCH' && error.fields.actualRole === 'ADMIN') {
        setFormError(
          <>
            This is an admin account.{' '}
            <Link to="/admin" className="link">
              Use the admin sign-in page
            </Link>
            .
          </>,
        );
      } else if (error.code === 'ROLE_MISMATCH') {
        const actual = error.fields.actualRole === 'ORGANIZER' ? 'ORGANIZER' : 'STUDENT';
        setSuggestedRole(actual);
        setFormError(actual === 'ORGANIZER' ? 'This is an organizer account.' : 'This is a student account.');
      } else {
        setFormError(errorMessage(error));
        setErrors(fieldErrors(error));
        focusFirstInvalid(formRef.current);
      }
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!EMAIL_RE.test(email.trim())) nextErrors.email = 'Enter the email address you registered with.';
    if (!password) nextErrors.password = 'Enter your password.';
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length) {
      focusFirstInvalid(formRef.current);
      return;
    }
    await logIn(accountType);
  };

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5">
      <h2 className="sr-only">
        Log in
      </h2>

      {sessionExpired && (
        <Notice tone="info" onDismiss={onDismissExpired}>
          Your session has expired. Please log in again.
        </Notice>
      )}
      {justRegistered && (
        <Notice tone="success" title="Account created">
          Log in with your new password to continue.
        </Notice>
      )}

      <fieldset>
        <legend className="label">I’m logging in as</legend>
        <div className="grid grid-cols-2 rounded-md border border-rule-strong p-1">
          {[
            { value: 'STUDENT', label: 'Student' },
            { value: 'ORGANIZER', label: 'Organizer' },
          ].map((option) => (
            <label
              key={option.value}
              className={`cursor-pointer rounded px-3 py-2.5 text-center text-[0.95rem] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                accountType === option.value ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink'
              }`}
            >
              <input
                type="radio"
                name="accountType"
                value={option.value}
                checked={accountType === option.value}
                onChange={() => setAccountType(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label="Email" error={errors.email}>
        <input
          className="input"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@university.edu"
        />
      </Field>

      <Field label="Password" error={errors.password}>
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>

      {formError && (
        <Notice tone="error">
          {formError}
          {suggestedRole && (
            <button
              type="button"
              className="btn btn-secondary mt-2 flex"
              disabled={busy}
              onClick={() => {
                setAccountType(suggestedRole);
                logIn(suggestedRole);
              }}
            >
              Continue as {suggestedRole === 'ORGANIZER' ? 'organizer' : 'student'}
            </button>
          )}
        </Notice>
      )}

      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </button>

      {accountType === 'ORGANIZER' && (
        <p className="text-sm text-ink-2">
          Organizer accounts are created by the UniPulse team for each club. They can’t be registered here.
        </p>
      )}
    </form>
  );
}

// ------------------------------------------------------------------------------------ register

function RegisterForm({ onRegistered }) {
  const { login } = useAuth();
  const formRef = useRef(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [kvkk, setKvkk] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);

  const validate = () => {
    const out = {};
    const name = fullName.trim();
    if (!name) out.full_name = 'Enter your full name.';
    else if (name.length > 120) out.full_name = 'Keep your name under 120 characters.';
    if (!EMAIL_RE.test(email.trim())) out.email = 'Enter a valid email address.';
    if (!PASSWORD_RULES.every((rule) => rule.test(password)))
      out.password = 'Your password needs an uppercase letter, a lowercase letter and a number.';
    else if (byteLength(password) > MAX_PASSWORD_BYTES) out.password = 'Your password is too long (72 bytes maximum).';
    if (!kvkk) out.kvkk_accepted = 'Please read and accept the privacy notice to create an account.';
    return out;
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length) {
      focusFirstInvalid(formRef.current);
      return;
    }

    setBusy(true);
    try {
      await authApi.register({ fullName: fullName.trim(), email: email.trim(), password, kvkkAccepted: true });
      // Sign the new student straight in; the page then redirects to where they were heading.
      await login({ email: email.trim(), password, expectedRole: 'STUDENT' }).catch(() => onRegistered(email.trim()));
    } catch (error) {
      setFormError(errorMessage(error));
      setErrors(fieldErrors(error));
      focusFirstInvalid(formRef.current);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5">
      <h2 className="sr-only">
        Create a student account
      </h2>
      <p className="text-[0.95rem] text-ink-2">Student accounts only. It takes less than a minute.</p>

      <Field label="Full name" error={errors.full_name}>
        <input
          className="input"
          type="text"
          autoComplete="name"
          value={fullName}
          maxLength={120}
          onChange={(e) => setFullName(e.target.value)}
        />
      </Field>

      <Field label="Email" error={errors.email}>
        <input
          className="input"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@university.edu"
        />
      </Field>

      <div>
        <Field label="Password" error={errors.password}>
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {/* Live checklist for the password rule (D3 "Check Password Rules"). */}
        <ul className="mt-3 grid gap-1.5 text-sm" aria-label="Password requirements">
          {PASSWORD_RULES.map((rule) => {
            const ok = rule.test(password);
            return (
              <li key={rule.id} className={`flex items-center gap-2 ${ok ? 'text-moss' : 'text-ink-2'}`}>
                <span
                  className={`grid h-4 w-4 place-items-center rounded-full border ${ok ? 'border-moss bg-moss text-paper' : 'border-rule-strong'}`}
                  aria-hidden="true"
                >
                  {ok && <IconCheck width={11} height={11} strokeWidth={2.4} />}
                </span>
                {rule.label}
                <span className="sr-only">{ok ? ' (done)' : ' (missing)'}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-[0.95rem]">
          <input
            type="checkbox"
            checked={kvkk}
            onChange={(e) => setKvkk(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]"
            aria-invalid={errors.kvkk_accepted ? 'true' : undefined}
            aria-describedby={errors.kvkk_accepted ? 'kvkk-error' : undefined}
          />
          <span>
            I have read and accept the{' '}
            <button type="button" className="link" onClick={() => setShowPrivacy(true)}>
              privacy notice (KVKK)
            </button>
            .
          </span>
        </label>
        {errors.kvkk_accepted && (
          <p id="kvkk-error" className="field-error">
            {errors.kvkk_accepted}
          </p>
        )}
      </div>

      {formError && <Notice tone="error">{formError}</Notice>}

      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account'}
      </button>

      <PrivacyNotice
        open={showPrivacy}
        onClose={() => setShowPrivacy(false)}
        onAccept={() => {
          setKvkk(true);
          setShowPrivacy(false);
        }}
      />
    </form>
  );
}
