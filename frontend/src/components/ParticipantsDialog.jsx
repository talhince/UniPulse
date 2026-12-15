import { useEffect, useState } from 'react';
import { eventApi } from '../api/services.js';
import { useLanguage } from '../context/LanguageContext.jsx';
import { errorMessage } from '../lib/errors.js';
import { Dialog } from './Dialog.jsx';
import { Notice } from './Notice.jsx';
import { Spinner } from './StateViews.jsx';

/** Who has registered for an event: for the club's organizers and SKS admins. */
export function ParticipantsDialog({ event, onClose }) {
  const { t } = useLanguage();
  const [people, setPeople] = useState(null);
  const [error, setError] = useState(null);
  const id = event?.event_id;

  useEffect(() => {
    if (!id) return undefined;
    setPeople(null);
    setError(null);
    const controller = new AbortController();
    eventApi
      .participants(id, controller.signal)
      .then(setPeople)
      .catch((err) => {
        if (err.name !== 'AbortError') setError(errorMessage(err));
      });
    return () => controller.abort();
  }, [id]);

  return (
    <Dialog open={Boolean(event)} onClose={onClose} labelledBy="participants-title" className="w-[min(34rem,calc(100vw-2rem))]">
      <div className="max-h-[80dvh] overflow-y-auto p-6 sm:p-7">
        <h2 id="participants-title" className="text-2xl">
          {t('participants.title')}{people ? ` (${people.length})` : ''}
        </h2>
        <p className="mt-1 text-ink-2">{event?.title}</p>

        <div className="mt-5">
          {error ? (
            <Notice tone="error">{error}</Notice>
          ) : !people ? (
            <Spinner label={t('participants.loading')} />
          ) : people.length === 0 ? (
            <p className="text-ink-2">{t('participants.empty')}</p>
          ) : (
            <ol className="divide-y divide-rule border-y border-rule">
              {people.map((person) => (
                <li key={person.user_id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                  <span lang="tr" className="font-medium">
                    {person.full_name}
                  </span>
                  <a href={`mailto:${person.email}`} className="link break-all text-sm">
                    {person.email}
                  </a>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="mt-7 flex justify-end">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
