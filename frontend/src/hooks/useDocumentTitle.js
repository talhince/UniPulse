import { useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext.jsx';

/** Sets the browser tab title, e.g. "My events · UniPulse" / "Etkinliklerim · UniPulse". */
export function useDocumentTitle(title) {
  const { t } = useLanguage();
  useEffect(() => {
    document.title = title ? `${title} · UniPulse` : `UniPulse · ${t('app.tagline')}`;
  }, [title, t]);
}
