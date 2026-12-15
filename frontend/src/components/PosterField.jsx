import { useEffect, useState } from 'react';
import { preparePoster } from '../lib/poster.js';
import { Poster } from './Poster.jsx';

/** Poster picker in the event form, with a preview framed the way the event card shows it. */
export function PosterField({ file, current, onChoose, onRemove }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const onChange = async (event) => {
    const chosen = event.target.files[0];
    event.target.value = ''; // so the same file can be chosen again
    if (!chosen) return;
    setError(null);
    try {
      onChoose(await preparePoster(chosen));
    } catch (err) {
      setError(err.message);
    }
  };

  const shown = preview ?? current;

  return (
    <div>
      <p className="label">
        Poster <span className="font-normal text-ink-2">(optional)</span>
      </p>
      {shown && <Poster src={shown} alt="Poster preview" className="mb-3 aspect-[2/1] max-w-sm rounded-lg" />}
      <div className="flex flex-wrap items-center gap-2">
        <input id="poster-file" type="file" accept="image/jpeg,image/png,image/webp" className="peer sr-only" onChange={onChange} />
        <label
          htmlFor="poster-file"
          className="btn btn-secondary cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-accent"
        >
          {shown ? 'Change poster' : 'Add poster'}
        </label>
        {shown && (
          <button type="button" className="btn btn-quiet" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : (
        <p className="field-hint">JPG, PNG or WEBP. It appears on the event card and at the top of the event page.</p>
      )}
    </div>
  );
}
