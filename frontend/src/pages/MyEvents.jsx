import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { registrationApi } from '../api/services.js';
import { useLanguage } from '../context/LanguageContext.jsx';
import { EventCard } from '../components/EventCard.jsx';
import { Notice } from '../components/Notice.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { EmptyState, ErrorState, CardSkeleton } from '../components/StateViews.jsx';
import { campusNow, eventsOverlap, formatShortDate, timeRange } from '../lib/time.js';
import { contentLang } from '../lib/lang.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/** My Events with Upcoming & Past tabs (D3 "View my events"). */
export default function MyEvents() {
  const { lang, t } = useLanguage();
  useDocumentTitle(t('myEvents.title'));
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

  const conflictPairs = useMemo(() => {
    const up = data?.upcoming ?? [];
    const pairs = [];
    for (let i = 0; i < up.length; i++) {
      for (let j = i + 1; j < up.length; j++) {
        if (eventsOverlap(up[i], up[j])) pairs.push([up[i], up[j]]);
      }
    }
    return pairs;
  }, [data]);

  return (
    <div className="shell pt-10 sm:pt-14">
      <header className="animate-rise">
        <h1 className="text-[2.75rem] leading-none sm:text-6xl">{t('myEvents.title')}</h1>
        <p className="mt-4 max-w-xl text-lg text-ink-2">{t('myEvents.subtitle')}</p>
      </header>

      {data?.upcoming.some((e) => e.is_cancelled) && (
        <div className="mt-8 space-y-2">
          {data.upcoming
            .filter((e) => e.is_cancelled)
            .map((event) => (
              <Notice key={event.event_id} tone="error" title={t('myEvents.cancelledUpcomingTitle')}>
                “<span lang={contentLang(event.title)}>{event.title}</span>” ({formatShortDate(event.date, lang)}){' '}
                {t('myEvents.cancelledUpcomingBody')}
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
              title={t('myEvents.removedTitle')}
              onDismiss={() => dismiss(event.notice_id)}
            >
              “<span lang={contentLang(event.title)}>{event.title}</span>” ({formatShortDate(event.date, lang)}){' '}
              {t('myEvents.removedBody')}
            </Notice>
          ))}
        </div>
      )}

      {tab === 'upcoming' && conflictPairs.length > 0 && (
        <div className="mt-6 space-y-2">
          {conflictPairs.map(([a, b]) => (
            <Notice key={`${a.event_id}-${b.event_id}`} tone="warning" title={t('myEvents.conflictTitle')}>
              {t('myEvents.conflictPair', {
                a: a.title,
                timeA: timeRange(a),
                b: b.title,
                timeB: timeRange(b),
                date: formatShortDate(a.date, lang),
              })}
            </Notice>
          ))}
        </div>
      )}

      <div className="mt-10">
        <Tabs
          idPrefix="my-events"
          label={t('myEvents.title')}
          active={tab}
          onChange={(id) => setParams(id === 'past' ? { tab: 'past' } : {}, { replace: true })}
          tabs={[
            { id: 'upcoming', label: t('myEvents.upcoming'), count: data?.upcoming.length },
            { id: 'past', label: t('myEvents.past'), count: data?.past.length },
          ]}
        />
      </div>

      <section id="my-events-panel" role="tabpanel" aria-labelledby={`my-events-tab-${tab}`} aria-busy={!data && !error}>
        {error ? (
          <div className="mt-8">
            <ErrorState error={error} onRetry={() => load()} title={t('myEvents.loadError')} />
          </div>
        ) : !data ? (
          <div className="mt-8">
            <CardSkeleton />
          </div>
        ) : list.length === 0 ? (
          <div className="mt-8">
            {tab === 'upcoming' ? (
              <EmptyState
                title={t('myEvents.emptyUpcomingTitle')}
                action={
                  <Link to="/" className="btn btn-primary">
                    {t('myEvents.findEvent')}
                  </Link>
                }
              >
                {t('myEvents.emptyUpcomingBody')}
              </EmptyState>
            ) : (
              <EmptyState title={t('myEvents.emptyPastTitle')}>{t('myEvents.emptyPastBody')}</EmptyState>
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
