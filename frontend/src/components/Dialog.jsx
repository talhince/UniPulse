import { useEffect, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext.jsx';

/**
 * Accessible modal built on the native <dialog> element
 * (focus trapping, Esc to close and the backdrop come for free).
 */
export function Dialog({ open, onClose, labelledBy, children, className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      // Clicking the backdrop (the dialog element itself) closes it.
      onClick={(e) => {
        if (e.target === ref.current) onClose?.();
      }}
    >
      {open && children}
    </dialog>
  );
}

/** Confirmation step used before destructive actions (D3 "Delete Event": confirm dialog). */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}) {
  const { t } = useLanguage();
  return (
    <Dialog open={open} onClose={busy ? undefined : onCancel} labelledBy="confirm-title">
      <div className="p-6 sm:p-7">
        <h2 id="confirm-title" className="text-2xl">
          {title}
        </h2>
        <div className="mt-3 text-ink-2">{children}</div>
        <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel ?? t('common.cancel')}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
            autoFocus
          >
            {busy ? t('common.working') : (confirmLabel ?? t('common.confirm'))}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
