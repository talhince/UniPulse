import { useCallback, useEffect, useState } from 'react';
import { organizerApi } from '../api/services.js';
import { useLanguage } from '../context/LanguageContext.jsx';
import { usePolling } from '../hooks/usePolling.js';
import { contentLang } from '../lib/lang.js';
import { formatShortDate } from '../lib/time.js';
import { Dialog } from './Dialog.jsx';

/**
 * Pops up as soon as an organizer opens the app (or within 30 s if it is already open)
 * when SKS has cancelled one of the club's events.
 */
export function OrganizerNotices() {
  const { lang, t } = useLanguage();
  const [unseen, setUnseen] = useState([]);

  const load = useCallback(() => {
    organizerApi
      .notifications()
      .then((all) => setUnseen(all.filter((n) => !n.seen)))
      .catch(() => {}); // it simply shows up on the next check
  }, []);

  useEffect(load, [load]);
  usePolling(load, 30000, true);

  const acknowledge = () => {
    const ids = unseen.map((n) => n.event_id);
    setUnseen([]);
    Promise.all(ids.map((id) => organizerApi.markSeen(id))).catch(() => {});
  };

  return (
    <Dialog
      open={unseen.length > 0}
      onClose={acknowledge}
      labelledBy="cancelled-title"
      className="w-[min(32rem,calc(100vw-2rem))]"
    >
      <div className="max-h-[80dvh] overflow-y-auto p-6 sm:p-7">
        <h2 id="cancelled-title" className="text-2xl">
          {unseen.length === 1 ? t('orgNotice.one') : t('orgNotice.many', { count: unseen.length })}
        </h2>
        <ul className="mt-4 space-y-4">
          {unseen.map((notice) => (
            <li key={notice.event_id} className="rounded-md bg-danger-soft p-4">
              <p className="font-semibold">
                <span lang={contentLang(notice.title)}>{notice.title}</span>{' '}
                <span className="font-normal text-ink-2">({formatShortDate(notice.date, lang)})</span>
              </p>
              <p className="mt-1 whitespace-pre-line" lang={contentLang(notice.reason)}>
                <span className="text-ink-2">{t('orgNotice.reason')}</span>
                {notice.reason}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-7 flex justify-end">
          <button type="button" className="btn btn-primary" onClick={acknowledge} autoFocus>
            {t('orgNotice.gotIt')}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
