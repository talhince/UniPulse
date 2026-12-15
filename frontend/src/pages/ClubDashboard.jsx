import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { eventApi, organizerApi } from '../api/services.js';
import { useLanguage } from '../context/LanguageContext.jsx';
import { CapacityMeter } from '../components/CapacityMeter.jsx';
import { ConfirmDialog } from '../components/Dialog.jsx';
import { Notice } from '../components/Notice.jsx';
import { ParticipantsDialog } from '../components/ParticipantsDialog.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/StateViews.jsx';
import { IconPlus } from '../components/Icons.jsx';
import { categoryLabel, categoryTone } from '../lib/categories.js';
import { errorMessage } from '../lib/errors.js';
import { contentLang } from '../lib/lang.js';
import { campusNow, dateParts, hasEnded, isHappeningNow, timeRange } from '../lib/time.js';
import { usePolling } from '../hooks/usePolling.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const LIVE_REFRESH_MS = 10000;

/**
 * Club Dashboard (SRS US-09..US-15, D3 Case 2: Club Event Management).
 * Shows only the organizer's club events, split into Upcoming & Past tabs,
 * with live participant counts and Create / Edit / Delete actions.
 */
export default function ClubDashboard() {
  const { t } = useLanguage();
  useDocumentTitle(t('dash.title'));
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'past' ? 'past' : 'upcoming';

  const [events, setEvents] = useState(null);
  const [clubs, setClubs] = useState([]); // an organizer can belong to several
  const [error, setError] = useState(null);
  const [now, setNow] = useState(() => campusNow());
  const [people, setPeople] = useState(null); // event whose registrations are shown
  const [reasons, setReasons] = useState({}); // event_id -> why SKS cancelled it

  // Flash notice passed from EventEditor after creating or updating an event.
  const [flash, setFlash] = useState(() => location.state?.notice ?? null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  // Clear router state so refreshing doesn't replay the flash notice.
  useEffect(() => {
    if (location.state?.notice) {
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location, navigate]);

  const load = useCallback(async (signal) => {
    try {
      const [mine, all] = await Promise.all([organizerApi.myClubs(signal), eventApi.list({}, signal)]);
      const ids = new Set(mine.map((c) => c.club_id));
      const data = all.filter((e) => ids.has(e.club_id));
      setClubs(mine);
      setEvents(data);
      if (data.some((e) => e.is_cancelled)) {
        const notices = await organizerApi.notifications(signal);
        setReasons(Object.fromEntries(notices.map((n) => [n.event_id, n.reason])));
      }
      setError(null);
      setNow(campusNow());
    } catch (err) {
      if (err.name !== 'AbortError') setError(err);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // Live participant count (SRS US-13, D3 "View Live Participant Count").
  usePolling(() => load(), LIVE_REFRESH_MS, events !== null);

  const { upcoming, past } = useMemo(() => {
    if (!events) return { upcoming: [], past: [] };
    const up = [];
    const old = [];
    for (const ev of events) {
      if (hasEnded(ev, now)) old.push(ev);
      else up.push(ev);
    }
    // Upcoming: soonest first; Past: most recent first.
    old.reverse();
    return { upcoming: up, past: old };
  }, [events, now]);

  const list = tab === 'past' ? past : upcoming;

  const onConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await eventApi.remove(deleteTarget.event_id);
      setEvents((prev) => prev.filter((e) => e.event_id !== deleteTarget.event_id));
      setFlash({ tone: 'success', text: t('dash.deleted', { title: deleteTarget.title }) });
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const totalUpcomingParticipants = useMemo(
    () => upcoming.reduce((sum, ev) => sum + (ev.is_cancelled ? 0 : ev.participant_count), 0),
    [upcoming],
  );

  return (
    <div className="shell pt-10 sm:pt-14">
      <header className="animate-rise flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {clubs.length > 0 && <p className="text-ink-2">{clubs.map((c) => c.name).join(' · ')}</p>}
          <h1 className="mt-1 text-[2.75rem] leading-none sm:text-6xl">{t('dash.title')}</h1>
          <p className="mt-4 max-w-xl text-lg text-ink-2">{t('dash.subtitle')}</p>
        </div>
        <Link to="/dashboard/new" className="btn btn-primary self-start sm:self-end">
          <IconPlus width={17} height={17} /> {t('dash.createEvent')}
        </Link>
      </header>

      {/* Quiet summary strip */}
      {events !== null && (
        <dl className="mt-10 grid grid-cols-3 gap-6 border-y border-rule py-5 sm:max-w-xl">
          <div>
            <dt className="text-sm text-ink-2">{t('dash.upcoming')}</dt>
            <dd className="nums mt-1 font-serif text-3xl text-ink">{upcoming.length}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-sm text-ink-2">
              <span className="live-dot" aria-hidden="true" /> {t('dash.registeredUpcoming')}
            </dt>
            <dd className="nums mt-1 font-serif text-3xl text-ink">{totalUpcomingParticipants}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-2">{t('dash.past')}</dt>
            <dd className="nums mt-1 font-serif text-3xl text-ink">{past.length}</dd>
          </div>
        </dl>
      )}

      {flash && (
        <div className="mt-6">
          <Notice tone={flash.tone} onDismiss={() => setFlash(null)}>
            {flash.text}
          </Notice>
        </div>
      )}

      <div className="mt-8">
        <Tabs
          idPrefix="club-events"
          label={t('dash.tabsLabel')}
          active={tab}
          onChange={(id) => setParams(id === 'past' ? { tab: 'past' } : {}, { replace: true })}
          tabs={[
            { id: 'upcoming', label: t('dash.upcoming'), count: events ? upcoming.length : undefined },
            { id: 'past', label: t('dash.past'), count: events ? past.length : undefined },
          ]}
        />
      </div>

      <section
        id="club-events-panel"
        role="tabpanel"
        aria-labelledby={`club-events-tab-${tab}`}
        aria-busy={events === null && !error}
      >
        {error && events === null ? (
          <div className="mt-8">
            <ErrorState error={error} onRetry={() => load()} title={t('dash.loadError')} />
          </div>
        ) : events === null ? (
          <div className="mt-8">
            <ListSkeleton rows={3} />
          </div>
        ) : list.length === 0 ? (
          <div className="mt-8">
            {tab === 'upcoming' ? (
              <EmptyState
                title={t('dash.emptyUpcomingTitle')}
                action={
                  <Link to="/dashboard/new" className="btn btn-primary">
                    <IconPlus width={17} height={17} /> {t('dash.createEvent')}
                  </Link>
                }
              >
                {t('dash.emptyUpcomingBody')}
              </EmptyState>
            ) : (
              <EmptyState title={t('dash.emptyPastTitle')}>{t('dash.emptyPastBody')}</EmptyState>
            )}
          </div>
        ) : (
          <ul className="animate-fade divide-y divide-rule border-b border-rule">
            {list.map((event) => (
              <DashboardEventRow
                key={event.event_id}
                event={event}
                now={now}
                reason={reasons[event.event_id]}
                showClub={clubs.length > 1}
                onParticipants={() => setPeople(event)}
                onDelete={() => {
                  setDeleteError(null);
                  setDeleteTarget(event);
                }}
              />
            ))}
          </ul>
        )}
      </section>

      <ParticipantsDialog event={people} onClose={() => setPeople(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('dash.deleteTitle')}
        confirmLabel={t('dash.deleteConfirm')}
        tone="danger"
        busy={deleteBusy}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={onConfirmDelete}
      >
        <p>{t('dash.deleteBody', { title: deleteTarget?.title })}</p>
        {deleteTarget && !hasEnded(deleteTarget, now) && deleteTarget.participant_count > 0 && (
          <p className="mt-2 font-semibold text-ink">
            {t('dash.deleteUpcomingWarn', {
              count: deleteTarget.participant_count,
              unit: deleteTarget.participant_count === 1 ? t('dash.studentSingular') : t('dash.studentPlural'),
            })}
          </p>
        )}
        {deleteTarget && hasEnded(deleteTarget, now) && deleteTarget.participant_count > 0 && (
          <p className="mt-2 font-semibold text-ink">
            {t('dash.deletePastWarn', {
              count: deleteTarget.participant_count,
              unit: deleteTarget.participant_count === 1 ? t('dash.studentSingular') : t('dash.studentPlural'),
            })}
          </p>
        )}
        <p className="mt-2 text-sm">{t('dash.deleteCalendarNote')}</p>
        {deleteError && (
          <div className="mt-4">
            <Notice tone="error">{deleteError}</Notice>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

function DashboardEventRow({ event, now, showClub, reason, onParticipants, onDelete }) {
  const { lang, t } = useLanguage();
  const parts = dateParts(event.date, lang);
  const ended = hasEnded(event, now);
  const live = !ended && !event.is_cancelled && isHappeningNow(event, now);

  return (
    <li className="grid gap-6 py-6 md:grid-cols-[7.5rem_minmax(0,1fr)_14rem_auto] md:items-center md:gap-8">
      {/* When */}
      <div className="text-sm leading-snug text-ink-2">
        <p className="text-ink">
          <span className="font-semibold">{parts.weekday}</span> {parts.day} {parts.month}
        </p>
        <p className="mt-0.5">{timeRange(event)}</p>
      </div>

      {/* What */}
      <div className="min-w-0">
        <h2 className="text-xl leading-snug sm:text-[1.35rem]">
          <Link to={`/events/${event.event_id}`} state={{ from: '/dashboard' }} lang={contentLang(event.title)} className="hover:underline decoration-accent decoration-1 underline-offset-4">
            {event.title}
          </Link>
        </h2>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.925rem] text-ink-2">
          <span className="inline-flex items-center gap-1.5">
            <span className={`cat-dot cat-${categoryTone(event.category)}`} aria-hidden="true" />
            {categoryLabel(event.category, lang)}
          </span>
          <span aria-hidden="true" className="text-ink-3">
            ·
          </span>
          <span lang={contentLang(event.location)}>{event.location}</span>
          {showClub && (
            <>
              <span aria-hidden="true" className="text-ink-3">
                ·
              </span>
              <span lang={contentLang(event.club_name)}>{event.club_name}</span>
            </>
          )}
          {live && (
            <>
              <span aria-hidden="true" className="text-ink-3">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-moss">
                <span className="live-dot" aria-hidden="true" /> {t('common.happeningNow')}
              </span>
            </>
          )}
        </p>
        {event.is_cancelled && (
          <p className="mt-2 text-sm">
            <span className="font-semibold text-danger">{t('dash.cancelledBySks')}</span>{' '}
            {reason && <span lang={contentLang(reason)}>{reason}</span>}
          </p>
        )}
      </div>

      {/* Live participant count */}
      <CapacityMeter
        size="sm"
        count={event.participant_count}
        capacity={event.capacity}
        isFull={event.is_full}
      />

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 md:justify-end">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onParticipants}>
          {t('common.participants')}
        </button>
        {!event.is_cancelled && (
          <Link to={`/dashboard/events/${event.event_id}/edit`} className="btn btn-secondary btn-sm">
            {t('common.edit')}
          </Link>
        )}
        <Link to="/dashboard/new" state={{ template: event }} className="btn btn-quiet btn-sm">
          {t('dash.duplicate')}
        </Link>
        <button
          type="button"
          className="btn btn-quiet btn-sm text-danger hover:bg-danger-soft hover:text-danger"
          onClick={onDelete}
        >
          {t('common.delete')}
        </button>
      </div>
    </li>
  );
}
