import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { calendarApi, eventApi, registrationApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { CapacityMeter } from '../components/CapacityMeter.jsx';
import { Notice } from '../components/Notice.jsx';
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
import { readJSON, writeJSON } from '../lib/storage.js';
import { campusNow, formatLongDate, hasEnded, isHappeningNow, timeRange } from '../lib/time.js';
import { usePolling } from '../hooks/usePolling.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const LIVE_REFRESH_MS = 10000;

/** Event ids a student has already saved to Google Calendar (the API has no read endpoint). */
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
  const id = Number(eventId);
  const navigate = useNavigate();
  const location = useLocation();
  const { isLoggedIn, isStudent, isOrganizer, user } = useAuth();

  const [event, setEvent] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [now, setNow] = useState(() => campusNow());

  // Attendance state: null = unknown/not checked, false = NotAttending, true = Attending.
  const [attending, setAttending] = useState(null);
  const [attendBusy, setAttendBusy] = useState(false);
  const [attendResult, setAttendResult] = useState(null); // { tone, text }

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
    setEvent(null);
    setLoadError(null);
    setAttendResult(null);
    setCalendarResult(null);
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
      .catch(() => setAttending(null));
    setSavedToCalendar(readSavedToCalendar(user.user_id).has(id));
    return () => controller.abort();
  }, [id, isStudent, user]);

  // Live participant count (D3 "do/ show live participant count").
  usePolling(() => loadEvent(), LIVE_REFRESH_MS, Boolean(event));

  const goToLogin = () => navigate(`/login?next=${encodeURIComponent(location.pathname)}`);

  // ---------------------------------------------------------------- Attend Event
  const onAttend = async () => {
    // D3: attend [not logged in] / redirect to login
    if (!isLoggedIn) return goToLogin();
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
        tone: 'success',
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

  return (
    <article className="shell py-10 sm:py-12">
      <BackLink />

      <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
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
            <Link to={`/?club=${event.club_id}`} className="link">
              {event.club_name}
            </Link>
          </p>

          <h1 className="mt-4 text-[2.4rem] leading-[1.05] sm:text-[3.4rem]">{event.title}</h1>

          {ended && <p className="mt-4 font-medium text-ink-2">This event has ended.</p>}
          {live && (
            <p className="mt-4 inline-flex items-center gap-2 font-medium text-moss">
              <span className="live-dot" aria-hidden="true" /> Happening now
            </p>
          )}

          <dl className="mt-10 grid gap-6 border-y border-rule py-7 sm:grid-cols-3">
            <Detail icon={IconCalendar} label="Date">
              {formatLongDate(event.date, now.date)}
            </Detail>
            <Detail icon={IconClock} label="Time">
              <span className="nums">{timeRange(event)}</span>
            </Detail>
            <Detail icon={IconPin} label="Location">
              {event.location}
            </Detail>
          </dl>

          <section className="mt-10" aria-labelledby="about-heading">
            <h2 id="about-heading" className="text-2xl">
              About this event
            </h2>
            {event.description ? (
              <p className="mt-4 max-w-[65ch] whitespace-pre-line text-[1.075rem] leading-relaxed text-ink">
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

            <div className="mt-6 grid gap-3">
              <AttendButton
                ended={ended}
                full={event.is_full}
                attending={attending}
                busy={attendBusy}
                isOrganizer={isOrganizer}
                onAttend={onAttend}
              />
              {attendResult && <Notice tone={attendResult.tone}>{attendResult.text}</Notice>}

              {!isOrganizer && !ended && (
                <button
                  type="button"
                  className="btn btn-secondary w-full"
                  onClick={onAddToCalendar}
                  disabled={calendarBusy}
                >
                  {savedToCalendar ? (
                    <>
                      <IconCheck /> Added to Google Calendar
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
            </div>

            {!ended && !isOrganizer && (
              <p className="mt-5 text-sm text-ink-2">
                Saving to your calendar doesn’t reserve a spot. Use “Attend Event” for that.
              </p>
            )}
            {isOrganizer && (
              <p className="mt-5 text-sm text-ink-2">
                Attending and saving to Google Calendar are available on student accounts.
              </p>
            )}
          </div>
        </aside>
      </div>
    </article>
  );
}

function BackLink() {
  return (
    <Link to="/" className="inline-flex items-center gap-2 text-[0.95rem] text-ink-2 transition-colors hover:text-ink">
      <IconArrowLeft width={16} height={16} /> All events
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
function AttendButton({ ended, full, attending, busy, isOrganizer, onAttend }) {
  if (attending) {
    return (
      <p className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-moss-soft px-4 font-semibold text-moss">
        <IconCheck /> {ended ? 'You attended this event' : 'You’re attending'}
      </p>
    );
  }
  if (ended) {
    return (
      <button type="button" className="btn btn-primary w-full" disabled>
        Registration closed
      </button>
    );
  }
  if (full) {
    return (
      <button type="button" className="btn btn-primary w-full" disabled>
        Event Full
      </button>
    );
  }
  if (isOrganizer) {
    return (
      <button type="button" className="btn btn-primary w-full" disabled>
        Attend Event
      </button>
    );
  }
  return (
    <button type="button" className="btn btn-primary w-full" onClick={onAttend} disabled={busy}>
      {busy ? 'Saving your spot…' : 'Attend Event'}
    </button>
  );
}
