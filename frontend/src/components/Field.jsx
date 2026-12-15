import { cloneElement, useId } from 'react';
import { useLanguage } from '../context/LanguageContext.jsx';

/**
 * Label + control + hint/error, wired up with aria attributes.
 * D3 "Create Event" sequence: errors are shown under each field.
 */
export function Field({ label, hint, error, children, className = '', optional = false }) {
  const { t } = useLanguage();
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
        {optional && <span className="font-normal text-ink-2"> {t('common.optional')}</span>}
      </label>
      {cloneElement(children, {
        id,
        'aria-invalid': error ? 'true' : undefined,
        'aria-describedby': describedBy,
      })}
      {error ? (
        <p id={errorId} className="field-error">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="field-hint">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
