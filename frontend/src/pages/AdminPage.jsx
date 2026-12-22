import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { adminApi, clubApi, eventApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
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

const TAB_IDS = ['events', 'clubs', 'organizers', 'students'];

/** /admin: the SKS office's own sign-in page and control panel. */
export default function AdminPage() {
  const { t } = useLanguage();
  useDocumentTitle(t('admin.title'));
  const { isLoggedIn, isAdmin, logout } = useAuth();

  if (!isLoggedIn) return <AdminLogin />;
  if (!isAdmin) {
    return (
      <section className="shell py-20">
        <h1 className="text-4xl">{t('admin.onlyTitle')}</h1>
        <p className="mt-4 max-w-xl text-ink-2">{t('admin.onlyBody')}</p>
        <button type="button" className="btn btn-secondary mt-8" onClick={() => logout()}>
          {t('auth.logout')}
        </button>
      </section>
    );
  }
  return <AdminPanel />;
}

function AdminLogin() {
  const { login, endedReason } = useAuth();
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError(t('admin.errBoth'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login({ email: email.trim(), password, expectedRole: 'ADMIN' });
    } catch (err) {
      setError(err.code === 'ROLE_MISMATCH' ? t('admin.errNotAdmin') : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell py-16">
      <div className="mx-auto max-w-sm rounded-lg border border-rule bg-paper-2 p-6 sm:p-8">
        <h1 className="text-3xl">{t('admin.title')}</h1>
        <p className="mt-2 text-ink-2">{t('admin.loginSub')}</p>
        <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
          {endedReason === 'expired' && <Notice tone="info">{t('login.sessionExpired')}</Notice>}
          <Field label={t('login.email')}>
            <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t('login.password')}>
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
            {busy ? t('login.loggingIn') : t('login.tabLogin')}
          </button>
        </form>
      </div>
    </div>
  );
}

function AdminPanel() {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const tab = TAB_IDS.includes(params.get('tab')) ? params.get('tab') : 'events';
  // EventEditor sends its "saved" message here.
  const flash = useLocation().state?.notice;

  const tabs = [
    { id: 'events', label: t('admin.tabEvents') },
    { id: 'clubs', label: t('admin.tabClubs') },
    { id: 'organizers', label: t('admin.tabOrganizers') },
    { id: 'students', label: t('admin.tabStudents') },
  ];

  return (
    <div className="shell pt-10 sm:pt-14">
      <h1 className="text-[2.75rem] leading-none sm:text-6xl">{t('admin.title')}</h1>
      <p className="mt-4 max-w-xl text-lg text-ink-2">{t('admin.panelSub')}</p>
      {flash && (
        <Notice tone={flash.tone} className="mt-6">
          {flash.text}
        </Notice>
      )}
      <div className="mt-8">
        <Tabs
          idPrefix="admin"
          label={t('admin.tabsLabel')}
          active={tab}
          onChange={(id) => setParams(id === 'events' ? {} : { tab: id }, { replace: true })}
          tabs={tabs}
        />
      </div>
      <section id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${tab}`} className="mt-6">
        {tab === 'events' && <AdminEvents />}
        {tab === 'clubs' && <AdminClubs />}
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
  const { t } = useLanguage();
  if (error && !items) return <ErrorState error={error} onRetry={() => load()} title={t('admin.listLoadError')} />;
  if (!items) return <ListSkeleton rows={3} />;
  if (items.length === 0) return <EmptyState title={empty} />;
  return children;
}

// ------------------------------------------------------------------------------------- events

function AdminEvents() {
  const { lang, t } = useLanguage();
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
      setReasonError(t('admin.errReason'));
      return;
    }
    action.run(() => adminApi.cancel(cancelling.event_id, reason.trim()), close);
  };

  return (
    <Loading items={items} error={error} load={load} empty={t('admin.noEvents')}>
      <Search label={t('admin.searchEvents')} value={query} onChange={setQuery} />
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
                  {formatShortDate(event.date, lang)} · {timeRange(event)} · <span lang={contentLang(event.club_name)}>{event.club_name}</span> ·{' '}
                  {event.participant_count} / {event.capacity} {t('admin.registered')}
                  {ended && ` · ${t('common.ended')}`}
                </p>
                {event.is_cancelled && (
                  <p className="mt-2 text-sm">
                    <span className="font-semibold text-danger">{t('common.cancelled')}.</span>{' '}
                    <span lang={contentLang(event.cancellation_reason)}>{event.cancellation_reason}</span>
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 md:justify-end">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPeople(event)}>
                  {t('common.participants')}
                </button>
                {event.is_cancelled ? (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRestoring(event)}>
                    {t('admin.restore')}
                  </button>
                ) : (
                  !ended && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCancelling(event)}>
                      {t('admin.cancelEvent')}
                    </button>
                  )
                )}
                <Link to={`/dashboard/events/${event.event_id}/edit`} className="btn btn-quiet btn-sm">
                  {t('common.edit')}
                </Link>
                <button type="button" className="btn btn-quiet btn-sm text-danger" onClick={() => setDeleting(event)}>
                  {t('common.delete')}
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
            {t('admin.cancelTitle')}
          </h2>
          <p className="mt-2 text-ink-2">{t('admin.cancelBody', { title: cancelling?.title })}</p>
          <Field label={t('admin.reason')} error={reasonError} className="mt-4">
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
              {t('admin.keepEvent')}
            </button>
            <button type="submit" className="btn btn-danger" disabled={action.busy}>
              {action.busy ? t('common.working') : t('admin.cancelEvent')}
            </button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(restoring)}
        title={t('admin.restoreTitle')}
        confirmLabel={t('admin.restoreConfirm')}
        tone="primary"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.restore(restoring.event_id), close)}
      >
        <p>{t('admin.restoreBody', { title: restoring?.title })}</p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('dash.deleteTitle')}
        confirmLabel={t('dash.deleteConfirm')}
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => eventApi.remove(deleting.event_id), close)}
      >
        <p>{t('admin.deleteEventBody', { title: deleting?.title })}</p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>
    </Loading>
  );
}

// -------------------------------------------------------------------------------------- clubs

function AdminClubs() {
  const { t } = useLanguage();
  const { items, error, load } = useList(adminApi.clubs);
  const organizers = useList(adminApi.organizers);
  const action = useAction(async () => {
    await Promise.all([load(), organizers.load()]);
  });
  const [name, setName] = useState('');
  const [createError, setCreateError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [newName, setNewName] = useState('');
  const [chosen, setChosen] = useState('');
  const [removing, setRemoving] = useState(null); // { organizer, club }
  const [deleting, setDeleting] = useState(null);
  const [addingTo, setAddingTo] = useState(null); // club that gets another organizer

  const onCreate = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setCreateError(t('admin.errClubName'));
      return;
    }
    setBusy(true);
    setCreateError(null);
    try {
      await adminApi.createClub(name.trim());
      setName('');
      await load();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setRenaming(null);
    setAddingTo(null);
    setRemoving(null);
    setDeleting(null);
    action.reset();
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Loading items={items} error={error} load={load} empty={t('admin.noClubs')}>
        <ul className="space-y-4 self-start">
          {items?.map((club) => {
            const members = (organizers.items ?? []).filter((o) => inClub(o, club.club_id));
            const inUse = club.organizer_count > 0 || club.event_count > 0;
            return (
              <li key={club.club_id} data-club={club.name} className="rounded-lg border border-rule bg-paper-2 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl" lang={contentLang(club.name)}>
                      {club.name}
                    </h2>
                    <p className="text-sm text-ink-2">
                      {club.organizer_count} {club.organizer_count === 1 ? t('admin.orgSingular') : t('admin.orgPlural')} ·{' '}
                      {club.event_count} {club.event_count === 1 ? t('feed.eventSingular') : t('feed.eventPlural')}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setRenaming(club);
                        setNewName(club.name);
                      }}
                    >
                      {t('admin.rename')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-quiet btn-sm text-danger"
                      disabled={inUse}
                      title={inUse ? t('admin.deleteClubDisabled') : undefined}
                      onClick={() => setDeleting(club)}
                    >
                      {t('common.delete')}
                    </button>
                  </div>
                </div>

                <ul className="mt-3 divide-y divide-rule border-t border-rule">
                  {members.map((o) => (
                    <li key={o.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <p className="min-w-0 break-all text-sm">
                        <span className="font-semibold" lang="tr">
                          {o.full_name}
                        </span>{' '}
                        <span className="text-ink-2">{o.email}</span>
                      </p>
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm"
                        disabled={o.clubs.length === 1}
                        title={o.clubs.length === 1 ? t('admin.removeOrgDisabled') : undefined}
                        onClick={() => setRemoving({ organizer: o, club })}
                      >
                        {t('common.remove')}
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mt-3"
                  onClick={() => {
                    setChosen('');
                    setAddingTo(club);
                  }}
                >
                  {t('admin.addOrganizer')}
                </button>
              </li>
            );
          })}
        </ul>
      </Loading>

      <form onSubmit={onCreate} noValidate className="space-y-4 self-start rounded-lg border border-rule bg-paper-2 p-5">
        <h2 className="text-2xl">{t('admin.newClub')}</h2>
        <Field label={t('admin.clubName')} error={createError}>
          <input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </Field>
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? t('admin.creating') : t('admin.createClub')}
        </button>
      </form>

      <ConfirmDialog
        open={Boolean(addingTo)}
        title={t('admin.addToClubTitle', { club: addingTo?.name ?? '' })}
        confirmLabel={t('admin.addToClubConfirm')}
        tone="primary"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => {
          if (!chosen) return;
          action.run(() => adminApi.addToClub(addingTo.club_id, Number(chosen)), close);
        }}
      >
        {addingTo && (organizers.items ?? []).every((o) => inClub(o, addingTo.club_id)) ? (
          <p>{t('admin.allInClub')}</p>
        ) : (
          <Field label={t('role.ORGANIZER')} hint={t('admin.orgSelectHint')}>
            <select className="input" value={chosen} onChange={(e) => setChosen(e.target.value)}>
              <option value="">{t('admin.chooseOrganizer')}</option>
              {addingTo &&
                organizers.items
                  ?.filter((o) => !inClub(o, addingTo.club_id))
                  .map((o) => (
                    <option key={o.user_id} value={o.user_id}>
                      {o.full_name} ({o.email})
                    </option>
                  ))}
            </select>
          </Field>
        )}
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(renaming)}
        title={t('admin.renameTitle')}
        confirmLabel={t('admin.saveName')}
        tone="primary"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => {
          if (!newName.trim()) return;
          action.run(() => adminApi.renameClub(renaming.club_id, newName.trim()), close);
        }}
      >
        <Field label={t('admin.newName')}>
          <input className="input" value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} />
        </Field>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        title={t('admin.removeFromClubTitle')}
        confirmLabel={t('common.remove')}
        busy={action.busy}
        onCancel={close}
        onConfirm={() =>
          action.run(() => adminApi.removeFromClub(removing.club.club_id, removing.organizer.user_id), close)
        }
      >
        <p>{t('admin.removeFromClubBody', { email: removing?.organizer.email, club: removing?.club.name })}</p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('admin.deleteClubTitle')}
        confirmLabel={t('admin.deleteClubConfirm')}
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.deleteClub(deleting.club_id), close)}
      >
        <p>{t('admin.deleteClubBody', { name: deleting?.name })}</p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>
    </div>
  );
}

// --------------------------------------------------------------------------------- organizers

const inClub = (organizer, clubId) => organizer.clubs.some((c) => c.club_id === clubId);

const EMPTY_ORGANIZER = { full_name: '', email: '', password: '', club_name: '', is_student: false };

/** New organizer account. The first club is chosen (or typed) here; more can be added in the Clubs tab. */
function OrganizerForm({ clubs, onCreated }) {
  const { t } = useLanguage();
  const [form, setForm] = useState(EMPTY_ORGANIZER);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);

  const setField = (name) => (e) => {
    const value = name === 'is_student' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((f) => ({ ...f, [name]: undefined }));
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const organizer = await adminApi.createOrganizer(form);
      setForm(EMPTY_ORGANIZER);
      setErrors({});
      await onCreated(organizer);
    } catch (err) {
      const mapped = fieldErrors(err);
      setErrors(mapped);
      setFormError(Object.keys(mapped).length ? t('admin.checkHighlighted') : errorMessage(err));
      focusFirstInvalid(formRef.current);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
      <Field label={t('register.fullName')} error={errors.full_name}>
        <input className="input" value={form.full_name} maxLength={120} onChange={setField('full_name')} />
      </Field>
      <Field label={t('login.email')} error={errors.email}>
        <input className="input" type="email" autoComplete="off" value={form.email} onChange={setField('email')} />
      </Field>
      <Field label={t('login.password')} error={errors.password} hint={t('admin.passwordHint')}>
        <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={setField('password')} />
      </Field>
      <Field label={t('editor.club')} error={errors.club_name} hint={t('admin.clubHint')}>
        <input className="input" list="club-names" maxLength={120} value={form.club_name} onChange={setField('club_name')} />
      </Field>
      <datalist id="club-names">
        {clubs.map((c) => (
          <option key={c.club_id} value={c.name} />
        ))}
      </datalist>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-[0.95rem]">
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]"
          checked={form.is_student}
          onChange={setField('is_student')}
        />
        <span>{t('admin.alsoStudent')}</span>
      </label>
      {formError && <Notice tone="error">{formError}</Notice>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? t('admin.creating') : t('admin.createOrganizer')}
        </button>
      </div>
    </form>
  );
}

function AdminOrganizers() {
  const { t } = useLanguage();
  const { items, error, load } = useList(adminApi.organizers);
  const action = useAction(load);
  const [clubs, setClubs] = useState([]);
  const [created, setCreated] = useState(null);
  const [resetting, setResetting] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    clubApi.list().then(setClubs).catch(() => {});
  }, [items]);

  const close = () => {
    setResetting(null);
    setDeleting(null);
    setNewPassword('');
    action.reset();
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Loading items={items} error={error} load={load} empty={t('admin.noOrganizers')}>
        <ul className="divide-y divide-rule self-start border-y border-rule">
          {items?.map((o) => (
            <li key={o.user_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <p className="font-semibold" lang="tr">
                  {o.full_name}
                </p>
                <p className="break-all text-sm text-ink-2">
                  {o.email} · {o.clubs.map((c) => c.name).join(', ')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setResetting(o)}>
                  {t('admin.resetPassword')}
                </button>
                <button type="button" className="btn btn-quiet btn-sm text-danger" onClick={() => setDeleting(o)}>
                  {t('common.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Loading>

      <div className="self-start rounded-lg border border-rule bg-paper-2 p-5">
        <h2 className="text-2xl">{t('admin.newOrganizer')}</h2>
        <OrganizerForm
          clubs={clubs}
          onCreated={async (organizer) => {
            setCreated(t('admin.organizerCreated', { email: organizer.email, club: organizer.clubs[0].name }));
            await load();
          }}
        />
        {created && (
          <Notice tone="success" className="mt-4">
            {created}
          </Notice>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(resetting)}
        title={t('admin.resetPwTitle')}
        confirmLabel={t('admin.savePassword')}
        tone="primary"
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.resetPassword(resetting.user_id, newPassword), close)}
      >
        <p>{t('admin.resetPwBody', { email: resetting?.email })}</p>
        <Field label={t('admin.newPassword')} className="mt-4" hint={t('admin.passwordHint')}>
          <input className="input" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </Field>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('admin.deleteOrgTitle')}
        confirmLabel={t('admin.deleteAccount')}
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.deleteOrganizer(deleting.user_id), close)}
      >
        <p>{t('admin.deleteOrgBody', { email: deleting?.email })}</p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>
    </div>
  );
}

// ----------------------------------------------------------------------------------- students

function AdminStudents() {
  const { t } = useLanguage();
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
    <Loading items={items} error={error} load={load} empty={t('admin.noStudents')}>
      <Search label={t('admin.searchStudents')} value={query} onChange={setQuery} />
      <ul className="divide-y divide-rule border-y border-rule">
        {shown.map((s) => (
          <li key={s.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0">
              <p className="font-semibold" lang="tr">
                {s.full_name}
              </p>
              <p className="break-all text-sm text-ink-2">
                {s.email} · {s.registration_count}{' '}
                {s.registration_count === 1 ? t('admin.regSingular') : t('admin.regPlural')}
              </p>
            </div>
            <button type="button" className="btn btn-quiet btn-sm text-danger" onClick={() => setDeleting(s)}>
              {t('common.delete')}
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('admin.deleteStudentTitle')}
        confirmLabel={t('admin.deleteAccount')}
        busy={action.busy}
        onCancel={close}
        onConfirm={() => action.run(() => adminApi.deleteStudent(deleting.user_id), close)}
      >
        <p>{t('admin.deleteStudentBody', { email: deleting?.email })}</p>
        {action.error && <p className="mt-3 text-danger">{action.error}</p>}
      </ConfirmDialog>
    </Loading>
  );
}
