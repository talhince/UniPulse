import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { authApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { Field } from '../components/Field.jsx';
import { Notice } from '../components/Notice.jsx';
import { PrivacyNotice } from '../components/PrivacyNotice.jsx';
import { IconCheck } from '../components/Icons.jsx';
import { errorMessage, fieldErrors } from '../lib/errors.js';
import { focusFirstInvalid } from '../lib/focusInvalid.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/* Password rule from the SRS/D3 and backend security.py: an uppercase letter, a lowercase letter and a number. */
const PASSWORD_RULES = [
  { id: 'upper', labelKey: 'register.ruleUpper', test: (v) => /[A-Z]/.test(v) },
  { id: 'lower', labelKey: 'register.ruleLower', test: (v) => /[a-z]/.test(v) },
  { id: 'digit', labelKey: 'register.ruleDigit', test: (v) => /\d/.test(v) },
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
  const { t } = useLanguage();
  const [registeredEmail, setRegisteredEmail] = useState(null);

  useDocumentTitle(mode === 'register' ? t('login.registerTitle') : t('login.title'));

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
          {t('login.heroStart')}
          <em className="text-accent">{t('login.heroEmphasis')}</em>
        </h1>
        <p className="mt-6 max-w-md text-pretty text-lg text-ink-2">{t('login.heroBody')}</p>
        <dl className="mt-10 grid max-w-md gap-5 border-t border-rule pt-8 text-[0.95rem]">
          <div className="grid grid-cols-[6.5rem_1fr] gap-4">
            <dt className="font-semibold">{t('login.studentsLabel')}</dt>
            <dd className="text-ink-2">{t('login.studentsDesc')}</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-4">
            <dt className="font-semibold">{t('login.organizersLabel')}</dt>
            <dd className="text-ink-2">{t('login.organizersDesc')}</dd>
          </div>
        </dl>
        <Link to="/" className="link mt-8 inline-flex min-h-11 items-center text-[0.95rem]">
          {t('login.browseGuest')}
        </Link>
      </section>

      <section className="order-1 md:order-2" aria-label={t('login.accountAria')}>
        <div className="rounded-lg border border-rule bg-paper-2/60 p-6 sm:p-8">
          <div role="tablist" aria-label={t('login.accountAria')} className="mb-7 flex border-b border-rule">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className="tab"
              onClick={() => switchMode('login')}
            >
              {t('login.tabLogin')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className="tab"
              onClick={() => switchMode('register')}
            >
              {t('login.tabRegister')}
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
  const { t } = useLanguage();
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
            {t('login.adminAccountPrefix')}
            <Link to="/admin" className="link">
              {t('login.adminAccountLink')}
            </Link>
            .
          </>,
        );
      } else if (error.code === 'ROLE_MISMATCH') {
        const actual = error.fields.actualRole === 'ORGANIZER' ? 'ORGANIZER' : 'STUDENT';
        setSuggestedRole(actual);
        setFormError(actual === 'ORGANIZER' ? t('login.isOrganizerAccount') : t('login.isStudentAccount'));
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
    if (!EMAIL_RE.test(email.trim())) nextErrors.email = t('login.errEmail');
    if (!password) nextErrors.password = t('login.errPassword');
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
      <h2 className="sr-only">{t('login.tabLogin')}</h2>

      {sessionExpired && (
        <Notice tone="info" onDismiss={onDismissExpired}>
          {t('login.sessionExpired')}
        </Notice>
      )}
      {justRegistered && (
        <Notice tone="success" title={t('login.accountCreatedTitle')}>
          {t('login.accountCreatedBody')}
        </Notice>
      )}

      <fieldset>
        <legend className="label">{t('login.loggingInAs')}</legend>
        <div className="grid grid-cols-2 rounded-md border border-rule-strong p-1">
          {[
            { value: 'STUDENT', label: t('role.STUDENT') },
            { value: 'ORGANIZER', label: t('role.ORGANIZER') },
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

      <Field label={t('login.email')} error={errors.email}>
        <input
          className="input"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t('login.emailPlaceholder')}
        />
      </Field>

      <Field label={t('login.password')} error={errors.password}>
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
              {suggestedRole === 'ORGANIZER' ? t('login.continueAsOrganizer') : t('login.continueAsStudent')}
            </button>
          )}
        </Notice>
      )}

      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? t('login.loggingIn') : t('login.tabLogin')}
      </button>

      {accountType === 'ORGANIZER' && <p className="text-sm text-ink-2">{t('login.organizerNote')}</p>}
    </form>
  );
}

// ------------------------------------------------------------------------------------ register

function RegisterForm({ onRegistered }) {
  const { login } = useAuth();
  const { t } = useLanguage();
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
    if (!name) out.full_name = t('register.errNameEmpty');
    else if (name.length > 120) out.full_name = t('register.errNameLong');
    if (!EMAIL_RE.test(email.trim())) out.email = t('register.errEmail');
    if (!PASSWORD_RULES.every((rule) => rule.test(password))) out.password = t('register.errPasswordRules');
    else if (byteLength(password) > MAX_PASSWORD_BYTES) out.password = t('register.errPasswordLong');
    if (!kvkk) out.kvkk_accepted = t('register.errKvkk');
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
      <h2 className="sr-only">{t('register.heading')}</h2>
      <p className="text-[0.95rem] text-ink-2">{t('register.subtitle')}</p>

      <Field label={t('register.fullName')} error={errors.full_name}>
        <input
          className="input"
          type="text"
          autoComplete="name"
          value={fullName}
          maxLength={120}
          onChange={(e) => setFullName(e.target.value)}
        />
      </Field>

      <Field label={t('login.email')} error={errors.email}>
        <input
          className="input"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t('login.emailPlaceholder')}
        />
      </Field>

      <div>
        <Field label={t('login.password')} error={errors.password}>
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {/* Live checklist for the password rule (D3 "Check Password Rules"). */}
        <ul className="mt-3 grid gap-1.5 text-sm" aria-label={t('register.rulesAria')}>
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
                {t(rule.labelKey)}
                <span className="sr-only">{ok ? t('register.ruleDone') : t('register.ruleMissing')}</span>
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
            {t('register.kvkkPrefix')}
            <button type="button" className="link" onClick={() => setShowPrivacy(true)}>
              {t('register.kvkkLink')}
            </button>
            {t('register.kvkkSuffix')}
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
        {busy ? t('register.creating') : t('register.submit')}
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
