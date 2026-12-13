import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { adminApi, clubApi, eventApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ConfirmDialog, Dialog } from '../components/Dialog.jsx';
import { Field } from '../components/Field.jsx';
import { Notice } from '../components/Notice.jsx';
import { ParticipantsDialog } from '../components/ParticipantsDialog.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/StateViews.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { errorMessage, fieldErrors } from '../lib/errors.js';
import { focusFirstInvalid } from '../lib/focusInvalid.js';
import { contentLang } from '../lib/lang.js';
import { campusNow, formatShortDate, hasEnded, timeRange } from '../lib/time.js';
import { usePolling } from '../hooks/usePolling.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const TABS = [
  { id: 'events', label: 'Events' },
  { id: 'organizers', label: 'Organizers' },
  { id: 'students', label: 'Students' },
];

/** /admin: the SKS office's own sign-in page and control panel. */
export default function AdminPage() {
  useDocumentTitle('SKS admin');
  const { isLoggedIn, isAdmin, logout } = useAuth();

  if (!isLoggedIn) return <AdminLogin />;
  if (!isAdmin) {
    return (
      <section className="shell py-20">
        <h1 className="text-4xl">SKS admins only</h1>
        <p className="mt-4 max-w-xl text-ink-2">
          You are signed in with an account that is not an admin. Log out first to use an admin account.
        </p>
        <button type="button" className="btn btn-secondary mt-8" onClick={() => logout()}>
          Log out
        </button>
      </section>
    );
  }
  return <AdminPanel />;
}

function AdminLogin() {
  const { login, endedReason } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login({ email: email.trim(), password, expectedRole: 'ADMIN' });
    } catch (err) {
      setError(err.code === 'ROLE_MISMATCH' ? 'This is not an admin account.' : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell py-16">
      <div className="mx-auto max-w-sm rounded-lg border border-rule bg-paper-2 p-6 sm:p-8">
        <h1 className="text-3xl">SKS admin</h1>
        <p className="mt-2 text-ink-2">Sign in to oversee events and accounts.</p>
        <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
          {endedReason === 'expired' && <Notice tone="info">Your session has expired. Please log in again.</Notice>}
          <Field label="Email">
            <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password">
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </form>
      </div>
    </div>
  );
}

function AdminPanel() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'events';
  // EventEditor sends its "saved" message here.
  const flash = useLocation().state?.notice;

  return (
    <div className="shell pt-10 sm:pt-14">
      <h1 className="text-[2.75rem] leading-none sm:text-6xl">SKS admin</h1>
      <p className="mt-4 max-w-xl text-lg text-ink-2">Oversee every club’s events and manage accounts.</p>
      {flash && (
        <Notice tone={flash.tone} className="mt-6">
          {flash.text}
        </Notice>
      )}
      <div className="mt-8">
        <Tabs
          idPrefix="admin"
          label="Admin sections"
          active={tab}
          onChange={(id) => setParams(id === 'events' ? {} : { tab: id }, { replace: true })}
          tabs={TABS}
        />
      </div>
      <section id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${tab}`} className="mt-6">
        {tab === 'events' && <AdminEvents />}
        {tab === 'organizers' && <AdminOrganizers />}
        {tab === 'students' && <AdminStudents />}
      </section>
    </div>
  );
}

/** Loads a list and lets the caller reload it after a change. */
function useList(fetcher) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(
    async (signal) => {
      try {
        setItems(await fetcher(signal));
        setError(null);
      } catch (err) {
        if (err.name !== 'AbortError') setError(err);
      }
    },
    [fetcher],
  );
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);
  return { items, error, load };
}

/** Runs the action behind a confirm dialog, keeping the dialog open if it fails. */
function useAction(after) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (action, done) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await after();
      done?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, reset: () => setError(null) };
}

const matches = (needle, ...values) =>
  values.join(' ').toLocaleLowerCase('tr').includes(needle.trim().toLocaleLowerCase('tr'));

function Search({ label, value, onChange }) {
  return (
    <input
      type="search"
      aria-label={label}
      placeholder={label}
      className="input mb-4 max-w-md"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function Loading({ items, error, load, empty, children }) {
  if (error && !items) return <ErrorState error={error} onRetry={() => load()} title="This list didn’t load" />;
  if (!items) return <ListSkeleton rows={3} />;
  if (items.length === 0) return <EmptyState title={empty} />;
  return children;
}

// ------------------------------------------------------------------------------------- events

function AdminEvents() {
  const { items, error, load } = useList(adminApi.events);
  usePolling(() => load(), 15000, items !== null);
  const action = useAction(load);
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(null);
  const [restoring, setRestoring] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const now = campusNow();

  const shown = (items ?? []).filter((e) => matches(query, e.title, e.club_name, e.location));

  const close = () => {
    setCancelling(null);
    setRestoring(null);
    setDeleting(null);
    setReason('');
    setReasonError(null);
    action.reset();
  };

  const submitCancel = (event) => {
    event.preventDefault();
    if (reason.trim().length < 5) {
      setReasonError('Write a reason of at least 5 characters.');
      return;
    }
    action.run(() => adminApi.cancel(cancelling.event_id, reason.trim()), close);
  };

  return (
    <Loading items={items} error={error} load={load} empty="No events yet">
      <Search label="Search events or clubs" value={query} onChange={setQuery} />
      <ul className="divide-y divide-rule border-y border-rule">
        {shown.map((event) => {
          const ended = hasEnded(event, now);
          return (
            <li key={event.event_id} className="grid gap-3 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
              <div className="min-w-0">
                <h2 className="text-xl leading-snug">
                  <Link to={`/events/${event.event_id}`} state={{ from: '/admin' }} className="hover:underline">
                    <span lang={contentLang(event.title)}>{event.title}</span>
                  </Link>
                </h2>
                <p className="mt-1 text-[0.925rem] text-ink-2">
                  {formatShortDate(event.date)} · {timeRange(event)} · <span lang={contentLang(event.club_name)}>{event.club_name}</span> ·{' '}
                  {event.participant_count} / {event.capacity} registered
                  {ended && ' · Ended'}
                </p>
                {event.is_cancelled && (
                  <p className="mt-2 text-sm">
                    <span className="font-semibold text-danger">Cancelled.</span>{' '}
                    <span lang={contentLang(event.cancellation_reason)}>{event.cancellation_reason}</span>
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 md:justify-end">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPeople(event)}>
                  Participants
                </button>
                {event.is_cancelled ? (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRestoring(event)}>
                    Restore
                  </button>
                ) : (
                  !ended && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCancelling(event)}>
                      Cancel event
                    </button>
                  )
                )}
                <Link to={`/dashboard/events/${event.event_id}/edit`} className="btn btn-quiet btn-sm">
                  Edit
                </Link>
                <button type="button" className="btn btn-quiet btn-sm text-danger" onClick={() => setDeleting(event)}>
                  Delete
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <ParticipantsDialog event={people} onClose={() => setPeople(null)} />

      <Dialog open={Boolean(cancelling)} onClose={action.busy ? undefined : close} labelledBy="cancel-title" className="w-[min(32rem,calc(100vw-2rem))]">
        <form onSubmit={submitCancel} noValidate className="p-6 sm:p-7">
          <h2 id="cancel-title" className="text-2xl">
            Cancel this event?
          </h2>
          <p className="mt-2 text-ink-2">
            “{cancelling?.title}” closes for registration. The club’s organizers are told at once and see your reason;
            students only see that it was cancelled.
          </p>
          <Field label="Reason" error={reasonError} className="mt-4">
            <textarea
              className="input"
              rows={4}
              maxLength={500}
              autoFocus
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError(null);
              }}
            />
          </Field>
          {action.error && (
            <Notice tone="error" className="mt-4">
              {action.error}
            </Notice>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={close} disabled={action.busy}>
              Keep the event
            </button>
            <button type="submit" className="btn btn-danger" disabled={action.busy}>
              {action.busy ? 'Working…' : 'Cancel event'}
            </button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(restoring)}
        title="Restore this event?"
        confirmLabel="Restore event"
        tone="primary"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.restore(restoring.event_id), close)}
      >
        <p>“{restoring?.title}” will be open again and the cancellation notice disappears.</p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this event?"
        confirmLabel="Delete event"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => eventApi.remove(deleting.event_id), close)}
      >
        <p>
          “{deleting?.title}” and its registrations are removed for good. To keep a record and give a reason, use
          “Cancel event” instead.
        </p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>
    </Loading>
  );
}

// --------------------------------------------------------------------------------- organizers

const EMPTY_ORGANIZER = { full_name: '', email: '', password: '', club_name: '' };

function AdminOrganizers() {
  const { items, error, load } = useList(adminApi.organizers);
  const action = useAction(load);
  const [clubs, setClubs] = useState([]);
  const [form, setForm] = useState(EMPTY_ORGANIZER);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [deleting, setDeleting] = useState(null);
  const formRef = useRef(null);

  useEffect(() => {
    clubApi.list().then(setClubs).catch(() => {});
  }, [items]);

  const setField = (name) => (e) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    setErrors((f) => ({ ...f, [name]: undefined }));
  };

  const onCreate = async (event) => {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    setCreated(null);
    try {
      const organizer = await adminApi.createOrganizer(form);
      setCreated(`${organizer.email} can now log in as an organizer of ${organizer.club_name}.`);
      setForm(EMPTY_ORGANIZER);
      setErrors({});
      await load();
    } catch (err) {
      const mapped = fieldErrors(err);
      setErrors(mapped);
      setFormError(Object.keys(mapped).length ? 'Check the highlighted fields.' : errorMessage(err));
      focusFirstInvalid(formRef.current);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setResetting(null);
    setDeleting(null);
    setNewPassword('');
    action.reset();
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Loading items={items} error={error} load={load} empty="No organizer accounts yet">
        <ul className="divide-y divide-rule self-start border-y border-rule">
          {items?.map((o) => (
            <li key={o.user_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <p className="font-semibold" lang="tr">
                  {o.full_name}
                </p>
                <p className="break-all text-sm text-ink-2">
                  {o.email} · <span lang={contentLang(o.club_name)}>{o.club_name}</span>
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setResetting(o)}>
                  Reset password
                </button>
                <button type="button" className="btn btn-quiet btn-sm text-danger" onClick={() => setDeleting(o)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Loading>

      <form ref={formRef} onSubmit={onCreate} noValidate className="space-y-4 self-start rounded-lg border border-rule bg-paper-2 p-5">
        <h2 className="text-2xl">New organizer</h2>
        <Field label="Full name" error={errors.full_name}>
          <input className="input" value={form.full_name} maxLength={120} onChange={setField('full_name')} />
        </Field>
        <Field label="Email" error={errors.email}>
          <input className="input" type="email" autoComplete="off" value={form.email} onChange={setField('email')} />
        </Field>
        <Field label="Password" error={errors.password} hint="An uppercase letter, a lowercase letter and a number.">
          <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={setField('password')} />
        </Field>
        <Field label="Club" error={errors.club_name} hint="Pick a club or type a new name.">
          <input className="input" list="club-names" maxLength={120} value={form.club_name} onChange={setField('club_name')} />
        </Field>
        <datalist id="club-names">
          {clubs.map((c) => (
            <option key={c.club_id} value={c.name} />
          ))}
        </datalist>
        {formError && <Notice tone="error">{formError}</Notice>}
        {created && <Notice tone="success">{created}</Notice>}
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Creating…' : 'Create organizer'}
        </button>
      </form>

      <ConfirmDialog
        open={Boolean(resetting)}
        title="Set a new password"
        confirmLabel="Save password"
        tone="primary"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.resetPassword(resetting.user_id, newPassword), close)}
      >
        <p>For {resetting?.email}. Tell them the new password yourself.</p>
        <Field label="New password" className="mt-4" hint="An uppercase letter, a lowercase letter and a number.">
          <input className="input" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </Field>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this organizer?"
        confirmLabel="Delete account"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.deleteOrganizer(deleting.user_id), close)}
      >
        <p>{deleting?.email} can no longer log in. The club and its events stay.</p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>
    </div>
  );
}

// ----------------------------------------------------------------------------------- students

function AdminStudents() {
  const { items, error, load } = useList(adminApi.students);
  const action = useAction(load);
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState(null);
  const shown = (items ?? []).filter((s) => matches(query, s.full_name, s.email));

  const close = () => {
    setDeleting(null);
    action.reset();
  };

  return (
    <Loading items={items} error={error} load={load} empty="No students have registered yet">
      <Search label="Search by name or email" value={query} onChange={setQuery} />
      <ul className="divide-y divide-rule border-y border-rule">
        {shown.map((s) => (
          <li key={s.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0">
              <p className="font-semibold" lang="tr">
                {s.full_name}
              </p>
              <p className="break-all text-sm text-ink-2">
                {s.email} · {s.registration_count} {s.registration_count === 1 ? 'registration' : 'registrations'}
              </p>
            </div>
            <button type="button" className="btn btn-quiet btn-sm text-danger" onClick={() => setDeleting(s)}>
              Delete
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this student?"
        confirmLabel="Delete account"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.deleteStudent(deleting.user_id), close)}
      >
        <p>
          {deleting?.email} and all of their data are removed, and their spots are given back. This cannot be undone.
        </p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>
    </Loading>
  );
}
