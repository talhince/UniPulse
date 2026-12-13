import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { registrationApi } from '../api/services.js';
import { EventCard } from '../components/EventCard.jsx';
import { Notice } from '../components/Notice.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { EmptyState, ErrorState, CardSkeleton } from '../components/StateViews.jsx';
import { campusNow, formatShortDate } from '../lib/time.js';
import { contentLang } from '../lib/lang.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/** My Events with Upcoming & Past tabs (CLAUDE.md, D3 "View my events"). */
export default function MyEvents() {
  useDocumentTitle('My events');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'past' ? 'past' : 'upcoming';

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(() => campusNow());

  const load = useCallback(async (signal) => {
    setError(null);
    try {
      const result = await registrationApi.myEvents(signal);
      setData(result);
      setNow(campusNow());
    } catch (err) {
      if (err.name !== 'AbortError') setError(err);
    }
  }, []);

  const dismiss = (noticeId) => {
    setData((d) => ({ ...d, cancelled: d.cancelled.filter((n) => n.notice_id !== noticeId) }));
    // If this fails the notice simply comes back on the next visit.
    registrationApi.dismissNotice(noticeId).catch(() => {});
  };

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const list = data ? data[tab] : [];
  const cancelled = data?.cancelled ?? [];

  return (
    <div className="shell pt-10 sm:pt-14">
      <header className="animate-rise">
        <h1 className="text-[2.75rem] leading-none sm:text-6xl">My events</h1>
        <p className="mt-4 max-w-xl text-lg text-ink-2">The events you’ve registered for, soonest first.</p>
      </header>

      {data?.upcoming.some((e) => e.is_cancelled) && (
        <div className="mt-8 space-y-2">
          {data.upcoming
            .filter((e) => e.is_cancelled)
            .map((event) => (
              <Notice key={event.event_id} tone="error" title="An event you registered for was cancelled">
                “<span lang={contentLang(event.title)}>{event.title}</span>” ({formatShortDate(event.date)}) will not
                take place.
              </Notice>
            ))}
        </div>
      )}

      {cancelled.length > 0 && (
        <div className="mt-8 space-y-2">
          {cancelled.map((event) => (
            <Notice
              key={event.notice_id}
              tone="info"
              title="An event was cancelled"
              onDismiss={() => dismiss(event.notice_id)}
            >
              “<span lang={contentLang(event.title)}>{event.title}</span>” ({formatShortDate(event.date)}) was removed by its organizer, so it’s no longer in your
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
            <CardSkeleton />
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
          <ul className="animate-fade mt-6 grid gap-5 md:grid-cols-2">
            {list.map((event) => (
              <EventCard key={event.event_id} event={event} now={now} going />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
