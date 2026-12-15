/** Shared loading / empty / error views so every page handles API states the same way. */
import { useLanguage } from '../context/LanguageContext.jsx';
import { errorMessage } from '../lib/errors.js';

export function Spinner({ label, className = '' }) {
  const { t } = useLanguage();
  return (
    <span className={`inline-flex items-center gap-2 text-ink-2 ${className}`} role="status">
      <svg width="16" height="16" viewBox="0 0 24 24" className="animate-spin" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
        <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <span className="text-sm">{label ?? t('common.loading')}</span>
    </span>
  );
}

/** Placeholder rows shaped like the event list while data loads. */
export function ListSkeleton({ rows = 4 }) {
  return (
    <div aria-hidden="true" className="divide-y divide-rule border-y border-rule">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-6 py-6">
          <div className="h-4 w-20 rounded bg-paper-3/80" />
          <div className="flex-1 space-y-3">
            <div className="h-5 w-2/3 rounded bg-paper-3/80" />
            <div className="h-3.5 w-1/3 rounded bg-paper-3/60" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ cards = 3 }) {
  return (
    <div aria-hidden="true" className="grid gap-5 md:grid-cols-2">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border border-rule">
          <div className="aspect-[2/1] bg-paper-3/80" />
          <div className="space-y-3 p-4">
            <div className="h-3.5 w-1/2 rounded bg-paper-3/60" />
            <div className="h-5 w-2/3 rounded bg-paper-3/80" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="animate-fade border-y border-rule py-14 text-center">
      <p className="font-serif text-2xl text-ink">{title}</p>
      {children && <p className="mx-auto mt-2 max-w-md text-ink-2">{children}</p>}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, title, heading: Heading = 'h2' }) {
  const { lang, t } = useLanguage();
  return (
    <div role="alert" className="animate-fade border-y border-rule py-14 text-center">
      <Heading className="text-2xl text-ink">{title ?? t('common.thatDidntLoad')}</Heading>
      <p className="mx-auto mt-2 max-w-md text-ink-2">{errorMessage(error, undefined, lang)}</p>
      {onRetry && (
        <button type="button" className="btn btn-secondary mt-6" onClick={onRetry}>
          {t('common.tryAgain')}
        </button>
      )}
    </div>
  );
}
