import { Link, useLocation } from 'react-router';
import { useLanguage } from '../context/LanguageContext.jsx';
import { categoryLabel, categoryTone } from '../lib/categories.js';
import { contentLang } from '../lib/lang.js';
import { posterSrc } from '../lib/poster.js';
import { hasEnded, isHappeningNow, relativeDayLabel, timeRange } from '../lib/time.js';
import { IconCheck } from './Icons.jsx';
import { Poster } from './Poster.jsx';

/**
 * One event as a picture card: cover on top, details below. The whole card is one link,
 * so a student reaches the details page in a single click.
 */
export function EventCard({ event, now, going = false }) {
  const location = useLocation();
  const { lang } = useLanguage();
  const ended = hasEnded(event, now);
  const src = posterSrc(event);
  const cat = categoryLabel(event.category, lang);

  return (
    <li className="group relative flex flex-col overflow-hidden rounded-lg border border-rule bg-paper-2 transition-colors hover:border-rule-strong">
      {src ? (
        <div className="relative">
          <Poster src={src} className="aspect-[2/1]" />
          <span aria-hidden="true" className="absolute left-3 top-3 rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-ink">
            {cat}
          </span>
        </div>
      ) : (
        <div aria-hidden="true" className={`poster-blank cat-${categoryTone(event.category)} grid aspect-[2/1] place-items-center`}>
          <span className="font-serif text-3xl text-ink">{cat}</span>
        </div>
      )}

      <div className="flex flex-1 flex-col p-4">
        <p className="text-sm font-semibold text-accent">
          {relativeDayLabel(event.date, now.date, lang)} · {timeRange(event)}
        </p>
        <h2 lang={contentLang(event.title)} className="mt-1 text-xl leading-snug">
          <Link
            to={`/events/${event.event_id}`}
            state={{ from: location.pathname + location.search }}
            className="decoration-accent decoration-1 underline-offset-4 after:absolute after:inset-0 group-hover:underline"
          >
            {event.title}
          </Link>
        </h2>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink-2">
          <span className={`cat-dot cat-${categoryTone(event.category)}`} aria-hidden="true" />
          <span className="sr-only">{cat},</span>
          <span lang={contentLang(event.club_name)}>{event.club_name}</span>
          <span aria-hidden="true" className="text-ink-3">·</span>
          <span lang={contentLang(event.location)}>{event.location}</span>
        </p>
        <p className="mt-auto pt-3 text-sm">
          <Availability event={event} ended={ended} live={!ended && isHappeningNow(event, now)} going={going} />
        </p>
      </div>
    </li>
  );
}

function Availability({ event, ended, live, going }) {
  const { t } = useLanguage();
  if (event.is_cancelled) return <span className="font-semibold text-danger">{t('common.cancelled')}</span>;
  if (ended) return <span className="text-ink-2">{going ? t('common.youWent') : t('common.ended')}</span>;
  if (going) {
    return (
      <span className="inline-flex items-center gap-1.5 font-semibold text-moss">
        <IconCheck width={15} height={15} /> {t('common.youGoing')}
      </span>
    );
  }
  if (event.is_full) return <span className="font-semibold text-danger">{t('common.full')}</span>;
  const spotsLeft = Math.max(event.capacity - event.participant_count, 0);
  return (
    <span className="inline-flex items-center gap-2 text-ink-2">
      {live && (
        <span className="inline-flex items-center gap-1.5 font-medium text-moss">
          <span className="live-dot" aria-hidden="true" />
          {t('common.happeningNow')}
          <span className="text-ink-3" aria-hidden="true">·</span>
        </span>
      )}
      {t(spotsLeft === 1 ? 'common.spotLeft' : 'common.spotsLeft', { count: spotsLeft })}
    </span>
  );
}
