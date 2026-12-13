import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { calendarApi, eventApi, registrationApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { CapacityMeter } from '../components/CapacityMeter.jsx';
import { ConfirmDialog } from '../components/Dialog.jsx';
import { Notice } from '../components/Notice.jsx';
import { ParticipantsDialog } from '../components/ParticipantsDialog.jsx';
import { Poster } from '../components/Poster.jsx';
import { ErrorState, Spinner } from '../components/StateViews.jsx';
import {
  IconArrowLeft,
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
import { campusNow, formatLongDate, hasEnded, isHappeningNow, timeRange } from '../lib/time.js';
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
  const [showPeople, setShowPeople] = useState(false);
  const myClubs = useMyClubs();

  const [event, setEvent] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [now, setNow] = useState(() => campusNow());

  // null = still checking, false = not attending, true = attending, 'unknown' = the check failed.
  const [attending, setAttending] = useState(null);
  const [attendBusy, setAttendBusy] = useState(false);
  const [attendResult, setAttendResult] = useState(null); // { tone, text }
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);

  const [savedToCalendar, setSavedToCalendar] = useState(false);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarResult, setCalendarResult] = useState(null);

  useDocumentTitle(event?.title ?? 'Event');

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

  // Is the student already registered? (GET /students/me/events)
  useEffect(() => {
    if (!isStudent) {
      setAttending(null);
      return undefined;
    }
    const controller = new AbortController();
    registrationApi
      .myEvents(controller.signal)
      .then(({ upcoming, past }) => setAttending([...upcoming, ...past].some((e) => e.event_id === id)))
      .catch((err) => {
        if (err.name !== 'AbortError') setAttending('unknown');
      });
    setSavedToCalendar(readSavedToCalendar(user.user_id).has(id));
    return () => controller.abort();
  }, [id, isStudent, user]);

  // Live participant count (D3 "do/ show live participant count").
  usePolling(() => loadEvent(), LIVE_REFRESH_MS, Boolean(event));

  const goToLogin = () => navigate(`/login?next=${encodeURIComponent(location.pathname)}`);

  // ---------------------------------------------------------------- Attend Event
  const attend = useCallback(async () => {
    setAttendBusy(true);
    setAttendResult(null);
    try {
      const { participant_count } = await registrationApi.attend(id);
      setEvent((e) => ({ ...e, participant_count, is_full: participant_count >= e.capacity }));
      setAttending(true);
      setAttendResult({ tone: 'success', text: 'You’re registered! The event is now in My events.' });
    } catch (err) {
      if (err.code === 'ALREADY_REGISTERED') setAttending(true);
      if (err.code === 'EVENT_FULL') setEvent((e) => ({ ...e, is_full: true }));
      setAttendResult({ tone: err.code === 'ALREADY_REGISTERED' ? 'info' : 'error', text: errorMessage(err) });
      if (err.code === 'EVENT_ENDED' || err.code === 'EVENT_FULL') loadEvent();
    } finally {
      setAttendBusy(false);
    }
  }, [id, loadEvent]);

  const onAttend = () => {
    // D3: attend [not logged in] / redirect to login
    if (!isLoggedIn) {
      sessionStorage.setItem(INTENT_KEY, String(id));
      return goToLogin();
    }
    return attend();
  };

  // Back from login after pressing "Attend Event": finish what the student started.
  const canAttend = Boolean(event) && !event.is_full && !event.is_cancelled && !hasEnded(event, now);
  useEffect(() => {
    if (!isStudent || attending === null || !event) return;
    if (sessionStorage.getItem(INTENT_KEY) !== String(id)) return;
    sessionStorage.removeItem(INTENT_KEY);
    if (attending !== true && canAttend) attend();
  }, [isStudent, attending, event, canAttend, id, attend]);

  const onCancelRegistration = async () => {
    setCancelBusy(true);
    try {
      const { participant_count } = await registrationApi.cancel(id);
      setEvent((e) => ({ ...e, participant_count, is_full: participant_count >= e.capacity }));
      setAttending(false);
      setAttendResult({ tone: 'info', text: 'Your spot was released. You can register again while places remain.' });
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
        text: 'Google Calendar opened in a new tab. Press “Save” there to keep the event in your calendar.',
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
            title={loadError.code === 'EVENT_NOT_FOUND' ? 'Event not found' : 'This event didn’t load'}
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
          <Spinner label="Loading event" />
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

  return (
    <article className="shell py-6 pb-28 sm:py-12 lg:pb-12">
      <BackLink />

      {event.image_url && (
        <a
          href={posterSrc(event)}
          target="_blank"
          rel="noreferrer"
          className="animate-fade mt-3 block overflow-hidden rounded-lg"
          aria-label={`Open the full poster for ${event.title} in a new tab`}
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
              {categoryLabel(event.category)}
            </span>
            <span aria-hidden="true" className="text-ink-3">
              ·
            </span>
            <Link to={`/?club=${event.club_id}`} className="link inline-block py-1">
              {event.club_name}
            </Link>
          </p>

          <h1 className="mt-3 text-[2.1rem] leading-[1.05] sm:text-[3.4rem]">{event.title}</h1>

          {cancelled && (
            <Notice tone="error" title="This event was cancelled" className="mt-4">
              It will not take place, and registration is closed.
            </Notice>
          )}
          {ended && <p className="mt-4 font-medium text-ink-2">This event has ended.</p>}
          {live && !cancelled && (
            <p className="mt-4 inline-flex items-center gap-2 font-medium text-moss">
              <span className="live-dot" aria-hidden="true" /> Happening now
            </p>
          )}

          <dl className="mt-6 grid gap-4 border-y border-rule py-5 sm:mt-10 sm:grid-cols-3 sm:gap-6 sm:py-7">
            <Detail icon={IconCalendar} label="Date">
              {formatLongDate(event.date, now.date)}
            </Detail>
            <Detail icon={IconClock} label="Time">
              {timeRange(event)}
            </Detail>
            <Detail icon={IconPin} label="Location">
              {event.location}
            </Detail>
          </dl>

          <section className="mt-8 sm:mt-10" aria-labelledby="about-heading">
            <h2 id="about-heading" className="text-2xl">
              About this event
            </h2>
            {event.description ? (
              <p
                lang={contentLang(event.description)}
                className="mt-4 max-w-[65ch] whitespace-pre-line text-[1.075rem] leading-relaxed text-ink"
              >
                {event.description}
              </p>
            ) : (
              <p className="mt-4 text-ink-2">The organizer hasn’t added a description yet.</p>
            )}
          </section>
        </div>

        {/* Action panel */}
        <aside aria-label="Attendance" className="animate-rise lg:sticky lg:top-24 lg:self-start" style={{ animationDelay: '60ms' }}>
          <div className="rounded-lg border border-rule bg-paper-2/60 p-6">
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-2 font-semibold">
                <IconUsers className="text-ink-2" /> Participants
              </p>
              {!ended && (
                <span className="inline-flex items-center gap-1.5 text-xs text-ink-2" title="Updates automatically">
                  <span className="live-dot" aria-hidden="true" /> Live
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
                      See who registered
                    </button>
                    {(isAdmin || !cancelled) && (
                      <Link to={`/dashboard/events/${event.event_id}/edit`} className="btn btn-secondary w-full">
                        Edit event
                      </Link>
                    )}
                    <Link to={isAdmin ? '/admin' : '/dashboard'} className="btn btn-quiet w-full">
                      {isAdmin ? 'Manage in admin panel' : 'Manage in club dashboard'}
                    </Link>
                  </>
                ) : (
                  !canAttendHere && <p className="text-sm text-ink-2">Attending is available on student accounts.</p>
                )}
              </div>
            )}

            {canAttendHere && !cancelled && (
              <div className="mt-6 grid gap-3">
                {/* On small screens this button lives in the bar pinned to the bottom. */}
                <div className="hidden lg:block">
                  <AttendButton {...attendProps} />
                </div>
                <div aria-live="polite">
                  {attendResult && <Notice tone={attendResult.tone}>{attendResult.text}</Notice>}
                </div>
                {attending === true && !ended && (
                  <button type="button" className="btn btn-quiet w-full" onClick={() => setConfirmCancel(true)}>
                    Cancel my registration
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
                        <IconCheck /> Open in Google Calendar again
                      </>
                    ) : (
                      <>
                        <IconCalendar /> Add to Google Calendar
                      </>
                    )}
                    <IconExternal width={15} height={15} className="text-ink-3" />
                  </button>
                )}
                {calendarResult && <Notice tone={calendarResult.tone}>{calendarResult.text}</Notice>}
                {!ended && attending !== true && (
                  <p className="text-sm text-ink-2">
                    Saving to your calendar doesn’t reserve a spot. Use “Attend Event” for that.
                  </p>
                )}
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
        open={confirmCancel}
        title="Give up your spot?"
        confirmLabel="Cancel registration"
        cancelLabel="Keep my spot"
        busy={cancelBusy}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={onCancelRegistration}
      >
        <p>
          Your place at “{event.title}” will be offered to other students. If you saved it to Google Calendar, remove it
          there yourself.
        </p>
      </ConfirmDialog>
    </article>
  );
}

/** Returns to wherever the visitor came from, keeping that page's filters and tab. */
function BackLink() {
  const from = useLocation().state?.from;
  const label = from?.startsWith('/my-events')
    ? 'My events'
    : from?.startsWith('/dashboard')
      ? 'Club dashboard'
      : from?.startsWith('/admin')
        ? 'Admin panel'
        : 'All events';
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
  if (attending) {
    return (
      <p className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-moss-soft px-4 font-semibold text-moss">
        <IconCheck /> {ended ? 'You attended this event' : 'You’re attending'}
      </p>
    );
  }
  const label = ended
    ? 'Registration closed'
    : checking
      ? 'Checking your registration…'
      : full
        ? 'Event Full'
        : busy
          ? 'Saving your spot…'
          : 'Attend Event';
  return (
    <button type="button" className="btn btn-primary w-full" onClick={onAttend} disabled={ended || checking || full || busy}>
      {label}
    </button>
  );
}
