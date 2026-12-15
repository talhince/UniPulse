/**
 * UI language context ('en' | 'tr'). Persists in localStorage under 'unipulse:lang'
 * and updates <html lang="..."> so screen readers and date pickers follow along.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getLang, LANG_KEY, setCurrentLang, translate } from '../lib/i18n.js';

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => getLang());

  const setLang = useCallback((next) => {
    if (next !== 'en' && next !== 'tr') return;
    setCurrentLang(next);
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'tr' ? 'en' : 'tr');
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Keep multiple open tabs in sync.
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== `unipulse:${LANG_KEY}`) return;
      try {
        const next = JSON.parse(event.newValue);
        if (next === 'en' || next === 'tr') {
          setCurrentLang(next);
          setLangState(next);
        }
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const t = useCallback((key, params) => translate(key, params, lang), [lang]);

  const value = useMemo(() => ({ lang, setLang, toggleLang, t }), [lang, setLang, toggleLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used inside <LanguageProvider>');
  return context;
}
