import { useLanguage } from '../context/LanguageContext.jsx';
import { Dialog } from './Dialog.jsx';

/**
 * Privacy notice shown during registration (D3 "Accept Privacy Notice", SRS KVKK requirement).
 * Its content describes exactly what this application stores.
 */
export function PrivacyNotice({ open, onClose, onAccept, intro, closeLabel }) {
  const { t } = useLanguage();
  return (
    <Dialog open={open} onClose={onClose} labelledBy="privacy-title" className="w-[min(36rem,calc(100vw-2rem))]">
      <div className="max-h-[80dvh] overflow-y-auto p-6 sm:p-8">
        <h2 id="privacy-title" className="text-2xl">
          {t('privacy.title')}
        </h2>
        {intro && <p className="mt-4 rounded-md bg-paper-2 p-4 font-semibold">{intro}</p>}
        <div className="mt-4 space-y-4 text-[0.95rem] text-ink-2">
          <p>{t('privacy.p1')}</p>
          <div>
            <p className="font-semibold text-ink">{t('privacy.storeHeading')}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>{t('privacy.store1')}</li>
              <li>{t('privacy.store2')}</li>
              <li>{t('privacy.store3')}</li>
              <li>{t('privacy.store4')}</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-ink">{t('privacy.whyHeading')}</p>
            <p className="mt-1">{t('privacy.whyBody')}</p>
          </div>
          <div>
            <p className="font-semibold text-ink">{t('privacy.rightsHeading')}</p>
            <p className="mt-1">{t('privacy.rightsBody')}</p>
          </div>
        </div>
        <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {closeLabel ?? t('common.close')}
          </button>
          {onAccept && (
            <button type="button" className="btn btn-primary" onClick={onAccept}>
              {t('privacy.accept')}
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
