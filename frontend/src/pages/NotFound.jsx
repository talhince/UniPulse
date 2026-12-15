import { Link } from 'react-router';
import { useLanguage } from '../context/LanguageContext.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

export default function NotFound() {
  const { t } = useLanguage();
  useDocumentTitle(t('notFound.title'));
  return (
    <section className="shell py-24">
      <p className="nums font-serif text-7xl italic text-ink-3">404</p>
      <h1 className="mt-4 text-4xl">{t('notFound.heading')}</h1>
      <p className="mt-3 max-w-lg text-ink-2">{t('notFound.body')}</p>
      <Link to="/" className="btn btn-primary mt-8">
        {t('guard.browseEvents')}
      </Link>
    </section>
  );
}
