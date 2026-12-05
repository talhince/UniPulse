import { Link } from 'react-router';
import { categoryLabel, categoryTone } from '../lib/categories.js';
import { hasEnded, isHappeningNow, timeRange, dateParts } from '../lib/time.js';
import { IconArrowRight } from './Icons.jsx';

/**
 * One event in a programme-style list: time on the left, title and details on
 * the right, availability at the end. The whole row is one link, so a student
 * reaches the details page in a single click.
 */
export function EventRow({ event, showDate = false, trailing, now }) {
  const ended = hasEnded(event, now);
  const live = !ended && isHappeningNow(event, now);
  const parts = dateParts(event.date);
  const spotsLeft = Math.max(event.capacity - event.participant_count, 0);

  return (
    <li className="group relative">
      <div className="grid grid-cols-[4.75rem_1fr] gap-x-4 py-5 sm:grid-cols-[7.5rem_1fr_auto] sm:gap-x-8 sm:py-6">
        {/* When */}
        <div className="nums pt-1 text-sm leading-snug text-ink-2">
          {showDate && (
            <p className="mb-1 text-ink">
              <span className="font-semibold">{parts.weekday}</span> {parts.day} {parts.month}
            </p>
          )}
          <p>{timeRange(event)}</p>
        </div>

        {/* What */}
        <div className="min-w-0">
          <h3 className="text-xl leading-snug sm:text-[1.4rem]">
            <Link
              to={`/events/${event.event_id}`}
              className="decoration-accent decoration-1 underline-offset-4 after:absolute after:inset-0 group-hover:underline"
            >
              {event.title}
            </Link>
          </h3>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.925rem] text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <span className={`cat-dot cat-${categoryTone(event.category)}`} aria-hidden="true" />
              {categoryLabel(event.category)}
            </span>
            <span aria-hidden="true" className="text-ink-3">·</span>
            <span>{event.club_name}</span>
            <span aria-hidden="true" className="text-ink-3">·</span>
            <span>{event.location}</span>
          </p>
          {/* Availability on small screens sits under the details. */}
          <p className="mt-2 text-sm sm:hidden">
            <Availability event={event} ended={ended} live={live} spotsLeft={spotsLeft} />
          </p>
        </div>

        {/* Availability / custom trailing content (desktop) */}
        <div className="relative z-10 col-span-2 mt-3 flex items-center justify-end gap-3 sm:col-span-1 sm:mt-0 sm:min-w-36 sm:flex-col sm:items-end sm:justify-center sm:gap-1.5">
          {trailing ?? (
            <>
              <span className="hidden text-sm sm:inline">
                <Availability event={event} ended={ended} live={live} spotsLeft={spotsLeft} />
              </span>
              <span className="hidden items-center gap-1 text-sm text-ink-3 transition-colors group-hover:text-accent sm:inline-flex">
                Details <IconArrowRight width={15} height={15} />
              </span>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

function Availability({ event, ended, live, spotsLeft }) {
  if (ended) return <span className="text-ink-2">Ended</span>;
  if (event.is_full) return <span className="font-semibold text-danger">Full</span>;
  return (
    <span className="nums inline-flex items-center gap-2 text-ink-2">
      {live && (
        <span className="inline-flex items-center gap-1.5 font-medium text-moss">
          <span className="live-dot" aria-hidden="true" />
          Happening now
          <span className="text-ink-3" aria-hidden="true">·</span>
        </span>
      )}
      {spotsLeft} {spotsLeft === 1 ? 'spot' : 'spots'} left
    </span>
  );
}
