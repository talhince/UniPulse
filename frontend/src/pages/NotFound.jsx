import { Link } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

export default function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <section className="shell py-24">
      <p className="nums font-serif text-7xl italic text-ink-3">404</p>
      <h1 className="mt-4 text-4xl">This page isn’t on the programme</h1>
      <p className="mt-3 max-w-lg text-ink-2">The link may be old, or the page may have moved.</p>
      <Link to="/" className="btn btn-primary mt-8">
        Browse events
      </Link>
    </section>
  );
}
