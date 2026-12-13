import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { clubApi, eventApi, registrationApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { EventRow } from '../components/EventRow.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/StateViews.jsx';
import { CATEGORIES, isCategory } from '../lib/categories.js';
import { EventFilter, groupByDate, upcomingOnly } from '../lib/eventFilter.js';
import { addDays, campusNow, formatLongDate, relativeDayLabel } from '../lib/time.js';
import { usePolling } from '../hooks/usePolling.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Event Feed (SRS US-01..US-03, D3 "Browse Events" / "Filter events (date, category, club)").
 * Filters live in the URL so a filtered feed can be shared and survives a refresh.
 * Path to attending: feed -> event row (1 click) -> "Attend Event" (2 clicks).
 */
export default function EventFeed() {
  useDocumentTitle(null);
  const { isLoggedIn, isStudent } = useAuth();
  const [params, setParams] = useSearchParams();

  const [events, setEvents] = useState(null);
  const [clubs, setClubs] = useState([]);
  const [error, setError] = useState(null);
  const [goingIds, setGoingIds] = useState(() => new Set());
  const [showFilters, setShowFilters] = useState(false); // small screens only
  const chips = useRef(null);
  const [now, setNow] = useState(() => campusNow());

  // ---- filter state (from the URL, validated)
  const category = isCategory(params.get('category')) ? params.get('category') : null;
  const date = DATE_RE.test(params.get('date') || '') ? params.get('date') : null;
  const clubId = Number(params.get('club')) || null;
  const query = params.get('q') || '';
  const thisWeek = params.get('week') === '1';
  const until = thisWeek ? addDays(now.date, 6) : null;
  const filter = useMemo(
    () => new EventFilter({ date, category, clubId, query, until }),
    [date, category, clubId, query, until],
  );
  const hiddenFilters = [date, clubId, thisWeek].filter(Boolean).length;

  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'date' && value) next.delete('week');
    if (key === 'week' && value) next.delete('date');
    setParams(next, { replace: true });
  };

  // ---- data
  const load = useCallback(async (signal) => {
    try {
      const data = await eventApi.list({}, signal);
      setEvents(data);
      setError(null);
      setNow(campusNow());
    } catch (err) {
      if (err.name !== 'AbortError') setError(err);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    clubApi
      .list(controller.signal)
      .then(setClubs)
      .catch(() => setClubs([])); // the club filter simply stays empty
    return () => controller.abort();
  }, [load]);

  // Which of these has the student already joined? A failure only hides the badge.
  useEffect(() => {
    if (!isStudent) {
      setGoingIds(new Set());
      return undefined;
    }
    const controller = new AbortController();
    registrationApi
      .myEvents(controller.signal)
      .then(({ upcoming }) => setGoingIds(new Set(upcoming.map((e) => e.event_id))))
      .catch(() => {});
    return () => controller.abort();
  }, [isStudent]);

  // Keep counts and "Full" labels fresh while the feed is open.
  usePolling(() => load(), 30000, events !== null);

  // The chip row scrolls on phones: make sure the selected category is on screen.
  useEffect(() => {
    const row = chips.current;
    const active = row?.querySelector('[aria-pressed="true"]');
    if (active) row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
  }, [category]);

  const upcoming = useMemo(() => (events ? upcomingOnly(events, now) : []), [events, now]);
  const visible = useMemo(() => filter.apply(upcoming), [filter, upcoming]);
  const groups = useMemo(() => groupByDate(visible), [visible]);

  return (
    <div className="shell pt-6 sm:pt-14">
      {/* Masthead */}
      <header className="animate-rise">
        <h1 className="text-3xl leading-none sm:text-6xl">What’s on</h1>
        <p className="mt-4 hidden max-w-xl text-lg text-ink-2 sm:block">
          Every upcoming club event on campus. Pick one to see the details and save your spot.
        </p>
        <p className="mt-2 text-sm text-ink-2">{formatLongDate(now.date, now.date)}</p>
        {!isLoggedIn && (
          <p className="mt-3 text-[0.95rem] text-ink-2">
            <Link to="/login?mode=register" className="link">
              Create a student account
            </Link>{' '}
            to attend events and keep them in your calendar.
          </p>
        )}
      </header>

      {/* Filters */}
      <section aria-label="Filter events" className="mt-4 border-y border-rule py-3 sm:mt-12 sm:py-5">
        <div className="mb-3 flex gap-2">
          <div className="min-w-0 flex-1 sm:max-w-md">
            <label htmlFor="filter-search" className="sr-only">
              Search events
            </label>
            <input
              id="filter-search"
              type="search"
              className="input"
              placeholder="Search events"
              value={query}
              onChange={(e) => setParam('q', e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-secondary sm:hidden"
            aria-expanded={showFilters}
            aria-controls="more-filters"
            onClick={() => setShowFilters((v) => !v)}
          >
            Filters{hiddenFilters ? ` (${hiddenFilters})` : ''}
          </button>
        </div>
        <div
          ref={chips}
          className="relative -mx-1 flex gap-2 overflow-x-auto px-1 py-1.5 max-sm:[mask-image:linear-gradient(to_right,black_85%,transparent)]"
          role="group"
          aria-label="Category"
        >
          <button type="button" className="chip" aria-pressed={!category} onClick={() => setParam('category', null)}>
            All
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              className="chip"
              aria-pressed={category === c.value}
              onClick={() => setParam('category', category === c.value ? null : c.value)}
            >
              <span className={`cat-dot cat-${c.tone}`} aria-hidden="true" />
              {c.label}
            </button>
          ))}
        </div>

        <div
          id="more-filters"
          className={`${showFilters ? 'grid' : 'hidden'} mt-3 gap-3 sm:grid sm:grid-cols-[minmax(0,12rem)_minmax(0,16rem)_auto_auto] sm:items-end`}
        >
          <div>
            <label htmlFor="filter-date" className="label">
              Date
            </label>
            <input
              id="filter-date"
              type="date"
              className="input"
              value={date || ''}
              min={now.date}
              onChange={(e) => setParam('date', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="filter-club" className="label">
              Club
            </label>
            <select
              id="filter-club"
              className="input"
              value={clubId || ''}
              onChange={(e) => setParam('club', e.target.value)}
            >
              <option value="">All clubs</option>
              {clubs.map((club) => (
                <option key={club.club_id} value={club.club_id}>
                  {club.name}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="chip justify-self-start sm:!min-h-11" aria-pressed={thisWeek} onClick={() => setParam('week', thisWeek ? null : '1')}>
            This week
          </button>
          {filter.isActive && (
            <button type="button" className="btn btn-quiet justify-self-start" onClick={() => setParams({}, { replace: true })}>
              Clear filters
            </button>
          )}
        </div>
      </section>

      {/* Results */}
      <section aria-live="polite" aria-busy={events === null} className="mt-2">
        {error && events === null ? (
          <div className="mt-8">
            <ErrorState error={error} onRetry={() => load()} title="The events didn’t load" />
          </div>
        ) : events === null ? (
          <div className="mt-8">
            <ListSkeleton />
          </div>
        ) : visible.length === 0 ? (
          <div className="mt-8">
            {filter.isActive ? (
              <EmptyState
                title="Nothing matches those filters"
                action={
                  <button type="button" className="btn btn-secondary" onClick={() => setParams({}, { replace: true })}>
                    Clear filters
                  </button>
                }
              >
                Try another date, category or club.
              </EmptyState>
            ) : (
              <EmptyState title="A quiet week on campus">
                No upcoming events yet. Clubs publish new ones all the time, so check back soon.
              </EmptyState>
            )}
          </div>
        ) : (
          <>
            <p className="py-4 text-sm text-ink-2">
              {visible.length} {visible.length === 1 ? 'event' : 'events'}
              {filter.isActive ? ' match your filters' : ' coming up'}
            </p>
            {groups.map((group, index) => (
              <section
                key={group.date}
                aria-labelledby={`day-${group.date}`}
                className="animate-rise"
                style={{ animationDelay: `${Math.min(index, 6) * 40}ms` }}
              >
                <h2
                  id={`day-${group.date}`}
                  className="sticky top-16 z-10 border-b border-rule-strong bg-paper pb-2 pt-6 text-2xl"
                >
                  {relativeDayLabel(group.date, now.date)}
                </h2>
                <ul className="divide-y divide-rule">
                  {group.events.map((event) => (
                    <EventRow key={event.event_id} event={event} now={now} going={goingIds.has(event.event_id)} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
