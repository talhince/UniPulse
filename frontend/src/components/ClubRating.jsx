import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext.jsx';
import { MIN_EVENTS_TO_RATE } from '../hooks/useClubRatings.js';
import { IconStar } from './Icons.jsx';

/** Compact inline average display: ★ 4.7 (12). Hidden when a club has no ratings yet. */
export function ClubRatingBadge({ average, count, className = '' }) {
  const { t } = useLanguage();
  if (!count || average == null) return null;
  return (
    <span className={`nums inline-flex items-center gap-1 text-sm text-ink-2 ${className}`}>
      <IconStar width={14} height={14} filled className="text-accent" />
      <span className="font-medium text-ink">{average.toFixed(1)}</span>
      <span className="text-ink-3">({count})</span>
      <span className="sr-only">{t('rating.summary', { avg: average.toFixed(1), count })}</span>
    </span>
  );
}

/**
 * Interactive 1–5 star rating control for a club.
 * Enforces the anti-abuse rule: a student must have attended at least 5 events in the club.
 */
export function ClubRatingControl({
  clubName,
  attendedCount = 0,
  myScore,
  average,
  count,
  onRate,
  compact = false,
}) {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState(0);
  const eligible = attendedCount >= MIN_EVENTS_TO_RATE;

  if (!eligible) {
    const clamped = Math.min(attendedCount, MIN_EVENTS_TO_RATE);
    const pct = (clamped / MIN_EVENTS_TO_RATE) * 100;
    return (
      <div className={compact ? 'mt-2' : ''}>
        <p className="nums text-xs text-ink-2">
          {t('rating.locked', { min: MIN_EVENTS_TO_RATE, current: clamped })}
        </p>
        <div
          className="mt-1.5 h-1 max-w-48 overflow-hidden rounded-full bg-paper-3"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={MIN_EVENTS_TO_RATE}
          aria-valuenow={clamped}
        >
          <div className="h-full rounded-full bg-accent/70 transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>
    );
  }

  const displayScore = hovered || myScore || 0;

  return (
    <div className={compact ? 'mt-2 flex flex-wrap items-center justify-between gap-2' : 'space-y-2'}>
      {!compact && (
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-ink">{t('rating.label', { club: clubName })}</p>
          <ClubRatingBadge average={average} count={count} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="radiogroup"
          aria-label={t('rating.label', { club: clubName })}
          className="inline-flex items-center gap-0.5"
          onMouseLeave={() => setHovered(0)}
        >
          {[1, 2, 3, 4, 5].map((star) => {
            const active = star <= displayScore;
            const checked = myScore === star;
            return (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={t('rating.starAria', { score: star })}
                onMouseEnter={() => setHovered(star)}
                onFocus={() => setHovered(star)}
                onBlur={() => setHovered(0)}
                onClick={() => onRate(checked ? null : star)}
                className={`grid h-8 w-8 cursor-pointer place-items-center rounded transition-colors ${
                  active ? 'text-accent' : 'text-ink-3 hover:text-ink-2'
                }`}
              >
                <IconStar width={compact ? 16 : 18} height={compact ? 16 : 18} filled={active} />
              </button>
            );
          })}
        </div>

        {myScore != null && (
          <span className="nums text-xs text-ink-2">
            {t('rating.yourRating', { score: myScore })}
          </span>
        )}

        {myScore != null && (
          <button
            type="button"
            onClick={() => onRate(null)}
            className="cursor-pointer text-xs text-ink-3 underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink"
          >
            {t('rating.clear')}
          </button>
        )}
      </div>
    </div>
  );
}
