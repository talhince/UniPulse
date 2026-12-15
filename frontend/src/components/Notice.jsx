import { useLanguage } from '../context/LanguageContext.jsx';
import { IconCheck, IconClose, IconInfo } from './Icons.jsx';

const TONES = {
  success: 'border-moss/40 bg-moss-soft text-ink',
  warning: 'border-ochre/50 bg-accent-soft/70 text-ink',
  error: 'border-danger/40 bg-danger-soft text-ink',
  info: 'border-rule bg-paper-2 text-ink',
};

const ICON_COLOUR = { success: 'text-moss', warning: 'text-accent', error: 'text-danger', info: 'text-ink-2' };

/**
 * Inline message for results of an action (success / error / info).
 * Errors use role="alert" so screen readers announce them.
 */
export function Notice({ tone = 'info', title, children, onDismiss, className = '' }) {
  const { t } = useLanguage();
  const Icon = tone === 'success' ? IconCheck : IconInfo;
  return (
    <div
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
      className={`animate-fade flex items-start gap-3 rounded-md border px-4 py-3 text-[0.95rem] ${TONES[tone]} ${className}`}
    >
      <Icon className={`mt-0.5 shrink-0 ${ICON_COLOUR[tone]}`} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5 text-ink-2' : ''}>{children}</div>}
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="-m-1 rounded p-1 text-ink-2 hover:text-ink" aria-label={t('common.dismiss')}>
          <IconClose width={16} height={16} />
        </button>
      )}
    </div>
  );
}
