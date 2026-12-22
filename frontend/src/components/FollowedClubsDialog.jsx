import { useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext.jsx';
import { useClubRatings } from '../hooks/useClubRatings.js';
import { contentLang } from '../lib/lang.js';
import { ClubRatingBadge, ClubRatingControl } from './ClubRating.jsx';
import { Dialog } from './Dialog.jsx';
import { IconBookmark, IconCheck } from './Icons.jsx';

/**
 * One-click modal from the main feed letting students inspect the clubs they follow,
 * follow/unfollow any campus club, and rate clubs they've attended at least 5 events with.
 */
export function FollowedClubsDialog({
  open,
  onClose,
  clubs = [],
  upcomingEvents = [],
  attendedByClub = new Map(),
  isFollowing,
  toggleFollow,
  onSelectClub,
  onShowFollowedFeed,
}) {
  const { t } = useLanguage();
  const { getSummary, setRating } = useClubRatings();

  const countsByClub = useMemo(() => {
    const map = new Map();
    for (const ev of upcomingEvents) {
      map.set(ev.club_id, (map.get(ev.club_id) ?? 0) + 1);
    }
    return map;
  }, [upcomingEvents]);

  const followed = useMemo(() => clubs.filter((c) => isFollowing(c.club_id)), [clubs, isFollowing]);
  const others = useMemo(() => clubs.filter((c) => !isFollowing(c.club_id)), [clubs, isFollowing]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      labelledBy="followed-clubs-title"
      className="w-[min(34rem,calc(100vw-2rem))]"
    >
      <div className="max-h-[80dvh] overflow-y-auto p-6 sm:p-7">
        <h2 id="followed-clubs-title" className="text-2xl">
          {t('clubs.dialogTitle')}
        </h2>
        <p className="mt-1.5 text-sm text-ink-2">{t('clubs.dialogSub')}</p>

        {clubs.length === 0 ? (
          <p className="mt-6 border-y border-rule py-6 text-sm text-ink-2">{t('clubs.noneAvailable')}</p>
        ) : (
          <div className="mt-6 space-y-6">
            {/* Followed section */}
            <section aria-labelledby="followed-section-heading">
              <h3 id="followed-section-heading" className="meta">
                {t('clubs.sectionFollowed')} ({followed.length})
              </h3>
              {followed.length === 0 ? (
                <p className="mt-2 text-sm text-ink-2">{t('clubs.noneFollowed')}</p>
              ) : (
                <ul className="mt-2 divide-y divide-rule border-y border-rule">
                  {followed.map((club) => {
                    const attendedCount = attendedByClub.get(club.club_id) ?? 0;
                    const summary = getSummary(club.club_id);
                    return (
                      <ClubRow
                        key={club.club_id}
                        club={club}
                        eventCount={countsByClub.get(club.club_id) ?? 0}
                        attendedCount={attendedCount}
                        summary={summary}
                        following
                        onRate={(score) => setRating(club.club_id, score, attendedCount)}
                        onToggle={() => toggleFollow(club.club_id)}
                        onSelect={() => {
                          onSelectClub?.(club.club_id);
                          onClose();
                        }}
                      />
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Other campus clubs */}
            {others.length > 0 && (
              <section aria-labelledby="other-clubs-heading">
                <h3 id="other-clubs-heading" className="meta">
                  {t('clubs.sectionAll')}
                </h3>
                <ul className="mt-2 divide-y divide-rule border-y border-rule">
                  {others.map((club) => {
                    const attendedCount = attendedByClub.get(club.club_id) ?? 0;
                    const summary = getSummary(club.club_id);
                    return (
                      <ClubRow
                        key={club.club_id}
                        club={club}
                        eventCount={countsByClub.get(club.club_id) ?? 0}
                        attendedCount={attendedCount}
                        summary={summary}
                        following={false}
                        onRate={(score) => setRating(club.club_id, score, attendedCount)}
                        onToggle={() => toggleFollow(club.club_id)}
                        onSelect={() => {
                          onSelectClub?.(club.club_id);
                          onClose();
                        }}
                      />
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        )}

        <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-ink-2">{t('clubs.followedSummary', { count: followed.length })}</span>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              {t('common.close')}
            </button>
            {followed.length > 0 && onShowFollowedFeed && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onShowFollowedFeed();
                  onClose();
                }}
              >
                {t('clubs.viewEvents')}
              </button>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function ClubRow({ club, eventCount, attendedCount, summary, following, onRate, onToggle, onSelect }) {
  const { t } = useLanguage();
  return (
    <li className="py-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <button
              type="button"
              onClick={onSelect}
              lang={contentLang(club.name)}
              className="link block max-w-full truncate text-left font-medium text-ink"
            >
              {club.name}
            </button>
            <ClubRatingBadge average={summary.average} count={summary.count} />
          </div>
          <p className="nums text-xs text-ink-2">{t('clubs.upcomingCount', { count: eventCount })}</p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={following}
          className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
            following
              ? 'border-moss/50 bg-moss-soft text-moss hover:border-moss'
              : 'border-rule-strong bg-transparent text-ink hover:bg-paper-2'
          }`}
        >
          {following ? (
            <>
              <IconCheck width={14} height={14} /> {t('clubs.following')}
            </>
          ) : (
            <>
              <IconBookmark width={14} height={14} /> {t('clubs.follow')}
            </>
          )}
        </button>
      </div>
      <ClubRatingControl
        compact
        clubName={club.name}
        attendedCount={attendedCount}
        myScore={summary.myScore}
        average={summary.average}
        count={summary.count}
        onRate={onRate}
      />
    </li>
  );
}
