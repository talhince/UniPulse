import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { calendarApi, eventApi, registrationApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { CapacityMeter } from '../components/CapacityMeter.jsx';
import { ClubRatingBadge, ClubRatingControl } from '../components/ClubRating.jsx';
import { ConfirmDialog } from '../components/Dialog.jsx';
import { Notice } from '../components/Notice.jsx';
import { ParticipantsDialog } from '../components/ParticipantsDialog.jsx';
import { Poster } from '../components/Poster.jsx';
import { ErrorState, Spinner } from '../components/StateViews.jsx';
import {
  IconArrowLeft,
  IconBookmark,
  IconCalendar,
  IconCheck,
  IconClock,
  IconExternal,
  IconPin,
  IconUsers,
} from '../components/Icons.jsx';
import { categoryLabel, categoryTone } from '../lib/categories.js';
import { errorMessage } from '../lib/errors.js';
import { googleCalendarUrl } from '../lib/googleCalendar.js';
import { contentLang } from '../lib/lang.js';
import { posterSrc } from '../lib/poster.js';
import { readJSON, writeJSON } from '../lib/storage.js';
import { campusNow, findConflicts, formatLongDate, hasEnded, isHappeningNow, timeRange } from '../lib/time.js';
import { countAttendedByClub, useClubRatings } from '../hooks/useClubRatings.js';
import { useFollowedClubs } from '../hooks/useFollowedClubs.js';
import { usePolling } from '../hooks/usePolling.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useMyClubs } from '../hooks/useMyClubs.js';

const LIVE_REFRESH_MS = 10000;

/** Set when a visitor presses "Attend Event" before logging in; consumed on return. */
const INTENT_KEY = 'unipulse:attend-intent';

/** Event ids a student has already opened in Google Calendar (the API has no read endpoint). */
const calendarKey = (userId) => `calendar:${userId}`;
const readSavedToCalendar = (userId) => new Set(readJSON(calendarKey(userId), []));
function rememberSavedToCalendar(userId, eventId) {
  const saved = readSavedToCalendar(userId);
  saved.add(eventId);
  writeJSON(calendarKey(userId), [...saved]);
}

/**
 * Event Details (SRS US-04..US-07, D3 "Attend Event" sequence + "Student's Event Attendance" states).
 * "Attend Event" and "Add to Google Calendar" are two independent actions (SRS user flow).
 */
export default function EventDetails() {
  const { eventId } = useParams();
  // Remounting per event means no message or state can leak from one event to the next.
  return <Details key={eventId} id={Number(eventId)} />;
}

function Details({ id }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isLoggedIn, isStudent, isOrganizer, isAdmin, user } = useAuth();
  const { lang, t } = useLanguage();
  const { isFollowing, toggleFollow } = useFollowedClubs();
  const { getSummary, setRating } = useClubRatings();
  const [showPeople, setShowPeople] = useState(false);
  const myClubs = useMyClubs();

  const [event, setEvent] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [now, setNow] = useState(() => campusNow());

  // null = still checking, false = not attending, true = attending, 'unknown' = the check failed.
  const [attending, setAttending] = useState(null);
  const [myUpcoming, setMyUpcoming] = useState([]);
  const [attendedByClub, setAttendedByClub] = useState(() => new Map());
  const [attendBusy, setAttendBusy] = useState(false);
  const [attendResult, setAttendResult] = useState(null); // { tone, text }
  const [confirmConflict, setConfirmConflict] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);

  const [savedToCalendar, setSavedToCalendar] = useState(false);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarResult, setCalendarResult] = useState(null);

  useDocumentTitle(event?.title ?? t('details.pageTitle'));

  const loadEvent = useCallback(
    async (signal) => {
      try {
        const data = await eventApi.get(id, signal);
        setEvent(data);
        setLoadError(null);
        setNow(campusNow());
      } catch (err) {
        if (err.name === 'AbortError') return;
        // Deleted by its organizer while open: switch to the "not found" view.
        if (err.code === 'EVENT_NOT_FOUND') setEvent(null);
        setLoadError(err);
      }
    },
    [id],
  );

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) {
      setLoadError({ code: 'EVENT_NOT_FOUND' });
      return undefined;
    }
    const controller = new AbortController();
    loadEvent(controller.signal);
    return () => controller.abort();
  }, [id, loadEvent]);

  // Is the student already registered? Also keeps upcoming registrations for schedule-conflict checks.
  useEffect(() => {
    if (!isStudent) {
      setAttending(null);
      setMyUpcoming([]);
      setAttendedByClub(new Map());
      return undefined;
    }
    const controller = new AbortController();
    registrationApi
      .myEvents(controller.signal)
      .then((res) => {
        setMyUpcoming(res.upcoming);
        setAttendedByClub(countAttendedByClub(res));
        setAttending([...res.upcoming, ...res.past].some((e) => e.event_id === id));
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setAttending('unknown');
      });
    setSavedToCalendar(readSavedToCalendar(user.user_id).has(id));
    return () => controller.abort();
  }, [id, isStudent, user]);

  const conflicts = useMemo(() => findConflicts(event, myUpcoming), [event, myUpcoming]);

  // Live participant count (D3 "do/ show live participant count").
  usePolling(() => loadEvent(), LIVE_REFRESH_MS, Boolean(event));

  const goToLogin = () => navigate(`/login?next=${encodeURIComponent(location.pathname)}`);

  // ---------------------------------------------------------------- Attend Event
  const attend = useCallback(async () => {
    setConfirmConflict(false);
    setAttendBusy(true);
    setAttendResult(null);
    try {
      const { participant_count } = await registrationApi.attend(id);
      setEvent((e) => {
        if (e) {
          setAttendedByClub((prev) => {
            const next = new Map(prev);
            next.set(e.club_id, (next.get(e.club_id) ?? 0) + 1);
            return next;
          });
        }
        return { ...e, participant_count, is_full: participant_count >= e.capacity };
      });
      setAttending(true);
      setAttendResult({ tone: 'success', text: t('details.registeredSuccess') });
    } catch (err) {
      if (err.code === 'ALREADY_REGISTERED') setAttending(true);
      if (err.code === 'EVENT_FULL') setEvent((e) => ({ ...e, is_full: true }));
      setAttendResult({ tone: err.code === 'ALREADY_REGISTERED' ? 'info' : 'error', text: errorMessage(err) });
      if (err.code === 'EVENT_ENDED' || err.code === 'EVENT_FULL') loadEvent();
    } finally {
      setAttendBusy(false);
    }
  }, [id, loadEvent, t]);

  const onAttend = () => {
    // D3: attend [not logged in] / redirect to login
    if (!isLoggedIn) {
      sessionStorage.setItem(INTENT_KEY, String(id));
      return goToLogin();
    }
    if (conflicts.length > 0) {
      setConfirmConflict(true);
      return undefined;
    }
    return attend();
  };

  // Back from login after pressing "Attend Event": finish what the student started.
  const canAttend = Boolean(event) && !event.is_full && !event.is_cancelled && !hasEnded(event, now);
  useEffect(() => {
    if (!isStudent || attending === null || !event) return;
    if (sessionStorage.getItem(INTENT_KEY) !== String(id)) return;
    sessionStorage.removeItem(INTENT_KEY);
    if (attending !== true && canAttend) {
      if (conflicts.length > 0) setConfirmConflict(true);
      else attend();
    }
  }, [isStudent, attending, event, canAttend, conflicts.length, id, attend]);

  const onCancelRegistration = async () => {
    setCancelBusy(true);
    try {
      const { participant_count } = await registrationApi.cancel(id);
      setEvent((e) => {
        if (e) {
          setAttendedByClub((prev) => {
            const next = new Map(prev);
            next.set(e.club_id, Math.max(0, (next.get(e.club_id) ?? 0) - 1));
            return next;
          });
        }
        return { ...e, participant_count, is_full: participant_count >= e.capacity };
      });
      setAttending(false);
      setAttendResult({ tone: 'info', text: t('details.spotReleased') });
    } catch (err) {
      if (err.code === 'NOT_REGISTERED') setAttending(false);
      setAttendResult({ tone: 'error', text: errorMessage(err) });
    } finally {
      setCancelBusy(false);
      setConfirmCancel(false);
    }
  };

  // ---------------------------------------------------------------- Add to Google Calendar
  const onAddToCalendar = async () => {
    if (!isLoggedIn) return goToLogin();
    // Open Google synchronously (inside the click) so pop-up blockers allow it;
    // the student confirms the save on Google Calendar (SRS assumptions, D3 "Confirm Save on Google").
    window.open(googleCalendarUrl(event), '_blank', 'noopener,noreferrer');
    setCalendarBusy(true);
    setCalendarResult(null);
    try {
      await calendarApi.add(id); // 201 created or 200 already added — both are fine
      rememberSavedToCalendar(user.user_id, id);
      setSavedToCalendar(true);
      setCalendarResult({
        tone: 'info',
        text: t('details.calendarOpened'),
      });
    } catch (err) {
      setCalendarResult({ tone: 'error', text: errorMessage(err) });
    } finally {
      setCalendarBusy(false);
    }
  };

  // ---------------------------------------------------------------- render
  if (loadError && !event) {
    return (
      <div className="shell py-12">
        <BackLink />
        <div className="mt-8">
          <ErrorState
            heading="h1"
            error={loadError}
            title={loadError.code === 'EVENT_NOT_FOUND' ? t('details.notFound') : t('details.loadError')}
            onRetry={loadError.code === 'EVENT_NOT_FOUND' ? undefined : () => loadEvent()}
          />
        </div>
      </div>
    );
  }

  if (!event) {
    return (
      <div className="shell py-12">
        <BackLink />
        <div className="mt-16">
          <Spinner label={t('details.loading')} />
        </div>
      </div>
    );
  }

  const ended = hasEnded(event, now);
  const live = !ended && isHappeningNow(event, now);
  // Organizers and admins manage events; an organizer who is also a student can attend too.
  const canAttendHere = isStudent || (!isOrganizer && !isAdmin);
  const canManage = isAdmin || Boolean(isOrganizer && myClubs?.some((c) => c.club_id === event.club_id));
  const cancelled = event.is_cancelled;
  const checking = isStudent && attending === null;
  const attendProps = {
    ended,
    full: event.is_full,
    attending: attending === true,
    checking,
    busy: attendBusy,
    onAttend,
  };

  const clubRating = getSummary(event.club_id);
  const clubAttendedCount = attendedByClub.get(event.club_id) ?? 0;

  return (
    <article className="shell py-6 pb-28 sm:py-12 lg:pb-12">
      <BackLink />

      {event.image_url && (
        <a
          href={posterSrc(event)}
          target="_blank"
          rel="noreferrer"
          className="animate-fade mt-3 block overflow-hidden rounded-lg"
          aria-label={t('details.posterAria', { title: event.title })}
        >
          <Poster src={posterSrc(event)} className="aspect-[4/3] sm:aspect-[21/9]" />
        </a>
      )}

      <div className="mt-5 grid gap-10 sm:mt-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
        {/* Main column */}
        <div className="animate-rise min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2">
            <span className="inline-flex items-center gap-2">
              <span className={`cat-dot cat-${categoryTone(event.category)}`} aria-hidden="true" />
              {categoryLabel(event.category, lang)}
            </span>
            <span aria-hidden="true" className="text-ink-3">
              ·
            </span>
            <Link to={`/?club=${event.club_id}`} className="link inline-block py-1">
              {event.club_name}
            </Link>
            <ClubRatingBadge average={clubRating.average} count={clubRating.count} />
            {isStudent && (
              <button
                type="button"
                aria-pressed={isFollowing(event.club_id)}
                onClick={() => toggleFollow(event.club_id)}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                  isFollowing(event.club_id)
                    ? 'border-moss/50 bg-moss-soft text-moss hover:border-moss'
                    : 'border-rule-strong bg-transparent text-ink hover:bg-paper-2'
                }`}
              >
                {isFollowing(event.club_id) ? (
                  <>
                    <IconCheck width={14} height={14} /> {t('clubs.following')}
                  </>
                ) : (
                  <>
                    <IconBookmark width={14} height={14} /> {t('clubs.follow')}
                  </>
                )}
              </button>
            )}
          </p>

          <h1 className="mt-3 text-[2.1rem] leading-[1.05] sm:text-[3.4rem]">{event.title}</h1>

          {cancelled && (
            <Notice tone="error" title={t('details.cancelledTitle')} className="mt-4">
              {t('details.cancelledBody')}
            </Notice>
          )}
          {ended && <p className="mt-4 font-medium text-ink-2">{t('details.ended')}</p>}
          {live && !cancelled && (
            <p className="mt-4 inline-flex items-center gap-2 font-medium text-moss">
              <span className="live-dot" aria-hidden="true" /> {t('common.happeningNow')}
            </p>
          )}

          <dl className="mt-6 grid gap-4 border-y border-rule py-5 sm:mt-10 sm:grid-cols-3 sm:gap-6 sm:py-7">
            <Detail icon={IconCalendar} label={t('details.date')}>
              {formatLongDate(event.date, now.date, lang)}
            </Detail>
            <Detail icon={IconClock} label={t('details.time')}>
              {timeRange(event)}
            </Detail>
            <Detail icon={IconPin} label={t('details.location')}>
              {event.location}
            </Detail>
          </dl>

          <section className="mt-8 sm:mt-10" aria-labelledby="about-heading">
            <h2 id="about-heading" className="text-2xl">
              {t('details.about')}
            </h2>
            {event.description ? (
              <p
                lang={contentLang(event.description)}
                className="mt-4 max-w-[65ch] whitespace-pre-line text-[1.075rem] leading-relaxed text-ink"
              >
                {event.description}
              </p>
            ) : (
              <p className="mt-4 text-ink-2">{t('details.noDesc')}</p>
            )}
          </section>
        </div>

        {/* Action panel */}
        <aside aria-label={t('details.attendanceAria')} className="animate-rise lg:sticky lg:top-24 lg:self-start" style={{ animationDelay: '60ms' }}>
          <div className="rounded-lg border border-rule bg-paper-2/60 p-6">
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-2 font-semibold">
                <IconUsers className="text-ink-2" /> {t('common.participants')}
              </p>
              {!ended && (
                <span className="inline-flex items-center gap-1.5 text-xs text-ink-2" title={t('details.liveTooltip')}>
                  <span className="live-dot" aria-hidden="true" /> {t('common.live')}
                </span>
              )}
            </div>
            <CapacityMeter
              className="mt-4"
              count={event.participant_count}
              capacity={event.capacity}
              isFull={event.is_full}
            />

            {(isOrganizer || isAdmin) && (
              <div className="mt-6 grid gap-3">
                {canManage ? (
                  <>
                    <button type="button" className="btn btn-secondary w-full" onClick={() => setShowPeople(true)}>
                      {t('details.seeRegistered')}
                    </button>
                    {(isAdmin || !cancelled) && (
                      <Link to={`/dashboard/events/${event.event_id}/edit`} className="btn btn-secondary w-full">
                        {t('details.editEvent')}
                      </Link>
                    )}
                    <Link to={isAdmin ? '/admin' : '/dashboard'} className="btn btn-quiet w-full">
                      {isAdmin ? t('details.manageAdmin') : t('details.manageDashboard')}
                    </Link>
                  </>
                ) : (
                  !canAttendHere && <p className="text-sm text-ink-2">{t('details.studentOnlyNote')}</p>
                )}
              </div>
            )}

            {canAttendHere && !cancelled && (
              <div className="mt-6 grid gap-3">
                {!ended && conflicts.length > 0 && (
                  <Notice tone="warning" title={t('details.conflictTitle')}>
                    {conflicts.length === 1 ? (
                      t('details.conflictSingle', {
                        title: conflicts[0].title,
                        time: timeRange(conflicts[0]),
                      })
                    ) : (
                      <>
                        <p>{t('details.conflictMany', { count: conflicts.length })}</p>
                        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-sm">
                          {conflicts.map((c) => (
                            <li key={c.event_id}>
                              <Link to={`/events/${c.event_id}`} className="link">
                                {c.title}
                              </Link>{' '}
                              ({timeRange(c)})
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </Notice>
                )}
                {/* On small screens this button lives in the bar pinned to the bottom. */}
                <div className="hidden lg:block">
                  <AttendButton {...attendProps} />
                </div>
                <div aria-live="polite">
                  {attendResult && <Notice tone={attendResult.tone}>{attendResult.text}</Notice>}
                </div>
                {attending === true && !ended && (
                  <button type="button" className="btn btn-quiet w-full" onClick={() => setConfirmCancel(true)}>
                    {t('details.cancelMyReg')}
                  </button>
                )}

                {!ended && (
                  <button
                    type="button"
                    className="btn btn-secondary w-full !whitespace-normal"
                    onClick={onAddToCalendar}
                    disabled={calendarBusy}
                  >
                    {savedToCalendar ? (
                      <>
                        <IconCheck /> {t('details.openCalendarAgain')}
                      </>
                    ) : (
                      <>
                        <IconCalendar /> {t('details.addToCalendar')}
                      </>
                    )}
                    <IconExternal width={15} height={15} className="text-ink-3" />
                  </button>
                )}
                {calendarResult && <Notice tone={calendarResult.tone}>{calendarResult.text}</Notice>}
                {!ended && attending !== true && (
                  <p className="text-sm text-ink-2">{t('details.calendarDisclaimer')}</p>
                )}
              </div>
            )}

            {isStudent && (
              <div className="mt-6 border-t border-rule pt-5">
                <ClubRatingControl
                  clubName={event.club_name}
                  attendedCount={clubAttendedCount}
                  myScore={clubRating.myScore}
                  average={clubRating.average}
                  count={clubRating.count}
                  onRate={(score) => setRating(event.club_id, score, clubAttendedCount)}
                />
              </div>
            )}
          </div>
        </aside>
      </div>

      {canAttendHere && !cancelled && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-paper px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
          {attendResult && <p className="mb-2 text-center text-sm text-ink-2" aria-hidden="true">{attendResult.text}</p>}
          <AttendButton {...attendProps} />
        </div>
      )}

      <ParticipantsDialog event={showPeople ? event : null} onClose={() => setShowPeople(false)} />

      <ConfirmDialog
        open={confirmConflict}
        title={t('details.conflictDialogTitle')}
        confirmLabel={t('details.conflictDialogConfirm')}
        tone="primary"
        busy={attendBusy}
        onCancel={() => setConfirmConflict(false)}
        onConfirm={attend}
      >
        <p>{t('details.conflictDialogBody')}</p>
        <ul className="mt-3 space-y-1.5 rounded-md border border-rule bg-paper-2 p-3 text-sm text-ink">
          {conflicts.map((c) => (
            <li key={c.event_id} className="flex items-baseline justify-between gap-3">
              <span className="font-medium" lang={contentLang(c.title)}>
                {c.title}
              </span>
              <span className="nums shrink-0 text-ink-2">{timeRange(c)}</span>
            </li>
          ))}
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmCancel}
        title={t('details.cancelDialogTitle')}
        confirmLabel={t('details.cancelDialogConfirm')}
        cancelLabel={t('details.cancelDialogCancel')}
        busy={cancelBusy}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={onCancelRegistration}
      >
        <p>{t('details.cancelDialogBody', { title: event.title })}</p>
      </ConfirmDialog>
    </article>
  );
}

/** Returns to wherever the visitor came from, keeping that page's filters and tab. */
function BackLink() {
  const { t } = useLanguage();
  const from = useLocation().state?.from;
  const label = from?.startsWith('/my-events')
    ? t('nav.myEvents')
    : from?.startsWith('/dashboard')
      ? t('nav.dashboard')
      : from?.startsWith('/admin')
        ? t('nav.admin')
        : t('details.backAll');
  return (
    <Link
      to={from || '/'}
      className="inline-flex min-h-11 items-center gap-2 text-[0.95rem] text-ink-2 transition-colors hover:text-ink"
    >
      <IconArrowLeft width={16} height={16} /> {label}
    </Link>
  );
}

function Detail({ icon: Icon, label, children }) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-sm text-ink-2">
        <Icon width={16} height={16} /> {label}
      </dt>
      <dd className="mt-1.5 text-[1.05rem] font-medium">{children}</dd>
    </div>
  );
}

/**
 * The button reflects D3's attendance states: NotAttending -> "Attend Event",
 * Attending -> confirmation, Full -> disabled "Event Full", Past -> disabled.
 */
function AttendButton({ ended, full, attending, checking, busy, onAttend }) {
  const { t } = useLanguage();
  if (attending) {
    return (
      <p className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-moss-soft px-4 font-semibold text-moss">
        <IconCheck /> {ended ? t('details.attendedPast') : t('details.attendingNow')}
      </p>
    );
  }
  const label = ended
    ? t('details.regClosed')
    : checking
      ? t('details.checkingReg')
      : full
        ? t('details.eventFull')
        : busy
          ? t('details.savingSpot')
          : t('details.attendBtn');
  return (
    <button type="button" className="btn btn-primary w-full" onClick={onAttend} disabled={ended || checking || full || busy}>
      {label}
    </button>
  );
}
