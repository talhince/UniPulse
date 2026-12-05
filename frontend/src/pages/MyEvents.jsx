import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { registrationApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { EventRow } from '../components/EventRow.jsx';
import { Notice } from '../components/Notice.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { EmptyState, ErrorState, ListSkeleton } from '../components/StateViews.jsx';
import { readJSON, writeJSON } from '../lib/storage.js';
import { campusNow, formatShortDate } from '../lib/time.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/**
 * Remembers the student's upcoming registrations between visits. If one disappears
 * without having ended, the organizer deleted the event (D3 attendance state
 * "Removed: remove from My Events, show cancellation notice").
 */
const snapshotKey = (userId) => `my-events:${userId}`;

function findCancelled(userId, upcoming, past) {
  const previous = readJSON(snapshotKey(userId), []);
  const stillListed = new Set([...upcoming, ...past].map((e) => e.event_id));
  const cancelled = previous.filter((e) => !stillListed.has(e.event_id));
  writeJSON(
    snapshotKey(userId),
    upcoming.map(({ event_id, title, date }) => ({ event_id, title, date })),
  );
  return cancelled;
}

/** My Events with Upcoming & Past tabs (CLAUDE.md, D3 "View my events"). */
export default function MyEvents() {
  useDocumentTitle('My events');
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'past' ? 'past' : 'upcoming';

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [cancelled, setCancelled] = useState([]);
  const [now, setNow] = useState(() => campusNow());

  const load = useCallback(
    async (signal) => {
      setError(null);
      try {
        const result = await registrationApi.myEvents(signal);
        setData(result);
        setNow(campusNow());
        setCancelled(findCancelled(user.user_id, result.upcoming, result.past));
      } catch (err) {
        if (err.name !== 'AbortError') setError(err);
      }
    },
    [user.user_id],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const list = data ? data[tab] : [];

  return (
    <div className="shell pt-10 sm:pt-14">
      <header className="animate-rise">
        <h1 className="text-[2.75rem] leading-none sm:text-6xl">My events</h1>
        <p className="mt-4 max-w-xl text-lg text-ink-2">The events you’ve registered for, soonest first.</p>
      </header>

      {cancelled.length > 0 && (
        <div className="mt-8 space-y-2">
          {cancelled.map((event) => (
            <Notice
              key={event.event_id}
              tone="info"
              title="An event was cancelled"
              onDismiss={() => setCancelled((list) => list.filter((e) => e.event_id !== event.event_id))}
            >
              “{event.title}” ({formatShortDate(event.date)}) was removed by its organizer, so it’s no longer in your
              list.
            </Notice>
          ))}
        </div>
      )}

      <div className="mt-10">
        <Tabs
          idPrefix="my-events"
          label="My events"
          active={tab}
          onChange={(id) => setParams(id === 'past' ? { tab: 'past' } : {}, { replace: true })}
          tabs={[
            { id: 'upcoming', label: 'Upcoming', count: data?.upcoming.length },
            { id: 'past', label: 'Past', count: data?.past.length },
          ]}
        />
      </div>

      <section id="my-events-panel" role="tabpanel" aria-labelledby={`my-events-tab-${tab}`} aria-busy={!data && !error}>
        {error ? (
          <div className="mt-8">
            <ErrorState error={error} onRetry={() => load()} title="Your events didn’t load" />
          </div>
        ) : !data ? (
          <div className="mt-8">
            <ListSkeleton rows={3} />
          </div>
        ) : list.length === 0 ? (
          <div className="mt-8">
            {tab === 'upcoming' ? (
              <EmptyState
                title="Nothing booked yet"
                action={
                  <Link to="/" className="btn btn-primary">
                    Find an event
                  </Link>
                }
              >
                When you attend an event it will appear here.
              </EmptyState>
            ) : (
              <EmptyState title="No past events yet">Events you attended will be kept here.</EmptyState>
            )}
          </div>
        ) : (
          <ul className="animate-fade divide-y divide-rule border-b border-rule">
            {list.map((event) => (
              <EventRow key={event.event_id} event={event} showDate now={now} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
