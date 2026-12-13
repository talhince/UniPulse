import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { eventApi, organizerApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ConfirmDialog } from '../components/Dialog.jsx';
import { Field } from '../components/Field.jsx';
import { Notice } from '../components/Notice.jsx';
import { PosterField } from '../components/PosterField.jsx';
import { ErrorState, Spinner } from '../components/StateViews.jsx';
import { IconArrowLeft } from '../components/Icons.jsx';
import { CATEGORIES } from '../lib/categories.js';
import { errorMessage, fieldErrors } from '../lib/errors.js';
import { focusFirstInvalid } from '../lib/focusInvalid.js';
import { posterSrc } from '../lib/poster.js';
import { campusNow, normaliseTime, shortTime } from '../lib/time.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useMyClubs } from '../hooks/useMyClubs.js';

const MAX_CAPACITY = 1_000_000;

const EMPTY_FORM = {
  title: '',
  category: CATEGORIES[0].value,
  date: '',
  start_time: '14:00',
  end_time: '16:00',
  location: '',
  capacity: '50',
  description: '',
};

const formFields = (ev) => ({
  title: ev.title,
  category: ev.category,
  date: ev.date,
  start_time: shortTime(ev.start_time),
  end_time: shortTime(ev.end_time),
  location: ev.location,
  capacity: String(ev.capacity),
  description: ev.description || '',
  club_id: ev.club_id,
});

/**
 * Unsaved input is kept for this browser tab, so leaving the page by mistake or an expired
 * session does not lose it.
 */
const draftKey = (userId, eventId) => `unipulse:draft:${userId}:${eventId ?? 'new'}`;
function readDraft(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null;
  }
}

/**
 * Create & Edit Event form (SRS US-10/US-11, D3 "Create Event" sequence & activity diagrams).
 * Validation errors appear directly under each field; server errors are mapped the same way.
 */
export default function EventEditor() {
  const { eventId } = useParams();
  const isEdit = Boolean(eventId);
  const id = isEdit ? Number(eventId) : null;
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const home = isAdmin ? '/admin' : '/dashboard';
  const clubs = useMyClubs(); // asked for only when there is more than one to choose from
  const chooseClub = !isEdit && clubs?.length > 1;

  useDocumentTitle(isEdit ? 'Edit event' : 'Create event');

  // "Duplicate" on the dashboard passes an event to start from; its date must be chosen anew.
  const template = useLocation().state?.template;
  const initial = template ? { ...formFields(template), date: '' } : EMPTY_FORM;
  const key = draftKey(user.user_id, id);
  const [restored, setRestored] = useState(() => !isEdit && !template && Boolean(readDraft(key)));
  const formRef = useRef(null);
  const [confirmChanges, setConfirmChanges] = useState(null); // payload awaiting confirmation
  // Poster: a newly chosen file, or the wish to remove the current one.
  const [posterFile, setPosterFile] = useState(null);
  const [posterRemoved, setPosterRemoved] = useState(false);
  const [copiedPoster, setCopiedPoster] = useState(() => posterSrc(template));

  const [form, setForm] = useState(() => (!isEdit && !template && readDraft(key)) || initial);
  const [loadedEvent, setLoadedEvent] = useState(null);
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState(null);

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isEdit) return undefined;
    if (!Number.isInteger(id) || id <= 0) {
      setLoadError({ code: 'EVENT_NOT_FOUND' });
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    Promise.all([
      eventApi.get(id, controller.signal),
      isAdmin ? [] : organizerApi.myClubs(controller.signal),
    ])
      .then(([ev, mine]) => {
        if (!isAdmin && !mine.some((c) => c.club_id === ev.club_id)) {
          setLoadError({ code: 'NOT_CLUB_ORGANIZER' });
          return;
        }
        setLoadedEvent(ev);
        const draft = readDraft(draftKey(user.user_id, id));
        setRestored(Boolean(draft));
        setForm(draft || formFields(ev));
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setLoadError(err);
      })
      .finally(() => {
        // A cancelled load (React starts it twice in development) must not show an empty form.
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, isEdit, isAdmin, user.user_id]);

  // Keep a duplicated event as the draft, so a reload does not lose it.
  useEffect(() => {
    if (!template) return;
    sessionStorage.setItem(key, JSON.stringify(initial));
    navigate('.', { replace: true, state: null });
  }, [template]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearDraft = () => sessionStorage.removeItem(key);

  const discardDraft = () => {
    clearDraft();
    setRestored(false);
    setErrors({});
    setForm(loadedEvent ? formFields(loadedEvent) : initial);
  };

  const setField = (name, value) => {
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      sessionStorage.setItem(key, JSON.stringify(next));
      return next;
    });
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const validate = () => {
    const out = {};
    const now = campusNow();
    const title = form.title.trim();
    const location = form.location.trim();

    if (!title) out.title = 'Enter an event title.';
    else if (title.length > 200) out.title = 'Keep the title under 200 characters.';

    if (!form.category) out.category = 'Choose a category.';

    if (!form.date) out.date = 'Choose a date.';
    else if (!isEdit && form.date < now.date) out.date = 'The event date cannot be in the past.';

    if (!form.start_time) out.start_time = 'Enter a start time.';
    if (!form.end_time) out.end_time = 'Enter an end time.';
    if (form.start_time && form.end_time) {
      const start = normaliseTime(form.start_time);
      const end = normaliseTime(form.end_time);
      if (end <= start) out.end_time = 'The end time must be after the start time.';
      else if (!isEdit && form.date === now.date && end <= now.time) {
        out.end_time = 'An event today must end in the future.';
      }
    }

    if (!location) out.location = 'Enter where the event will take place.';
    else if (location.length > 200) out.location = 'Keep the location under 200 characters.';

    const cap = Number(form.capacity);
    if (!Number.isInteger(cap) || cap <= 0) out.capacity = 'Capacity must be a whole number greater than 0.';
    else if (cap > MAX_CAPACITY) out.capacity = `Capacity must be ${MAX_CAPACITY.toLocaleString('en-GB')} or less.`;
    else if (loadedEvent && cap < loadedEvent.participant_count) {
      out.capacity = `Capacity can’t be below the ${loadedEvent.participant_count} students already registered.`;
    }

    return out;
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length) {
      focusFirstInvalid(formRef.current);
      return;
    }

    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      category: form.category,
      date: form.date,
      start_time: normaliseTime(form.start_time),
      end_time: normaliseTime(form.end_time),
      location: form.location.trim(),
      capacity: Number(form.capacity),
      ...(chooseClub && { club_id: Number(form.club_id || clubs[0].club_id) }),
    };

    // Registered students planned around the old time and place: ask before changing them.
    const moved =
      loadedEvent?.participant_count > 0 &&
      (payload.date !== loadedEvent.date ||
        payload.start_time !== normaliseTime(loadedEvent.start_time) ||
        payload.location !== loadedEvent.location);
    const intoPast = isEdit && `${payload.date}T${payload.end_time}` <= `${campusNow().date}T${campusNow().time}`;
    if (moved || intoPast) {
      setConfirmChanges({ payload, moved, intoPast });
      return;
    }
    await save(payload);
  };

  const savePoster = async (savedId) => {
    if (posterFile) await eventApi.setImage(savedId, posterFile);
    else if (posterRemoved && loadedEvent?.image_url) await eventApi.removeImage(savedId);
    else if (copiedPoster) {
      // 'reload': the copy cached by <img> was fetched without CORS headers and fetch() would reject it.
      const response = await fetch(copiedPoster, { cache: 'reload' });
      if (!response.ok) throw new Error('The original poster could not be read.');
      await eventApi.setImage(savedId, await response.blob());
    }
  };

  const save = async (payload) => {
    setConfirmChanges(null);
    setBusy(true);
    try {
      const saved = isEdit ? await eventApi.update(id, payload) : await eventApi.create(payload);
      clearDraft();
      // The event itself is saved by now, so a poster problem must not look like a failed save.
      let posterError = null;
      try {
        await savePoster(saved.event_id);
      } catch (err) {
        posterError = errorMessage(err);
      }
      const done = isEdit ? `Saved changes to “${saved.title}”.` : `Published “${saved.title}” on the main feed.`;
      navigate(home, {
        replace: true,
        state: {
          notice: posterError
            ? { tone: 'error', text: `${done} The poster was not updated: ${posterError} Open Edit to try again.` }
            : { tone: 'success', text: done },
        },
      });
    } catch (err) {
      const mapped = fieldErrors(err);
      if (err.code === 'CAPACITY_BELOW_PARTICIPANTS') mapped.capacity = errorMessage(err);
      setErrors(mapped);
      setFormError(mapped._form || errorMessage(err));
      focusFirstInvalid(formRef.current);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="shell py-12">
        <BackToDashboard to={home} />
        <div className="mt-16">
          <Spinner label="Loading event" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="shell py-12">
        <BackToDashboard to={home} />
        <div className="mt-8">
          <ErrorState heading="h1" error={loadError} title="Can’t edit this event" />
        </div>
      </div>
    );
  }

  return (
    <div className="shell py-10 sm:py-12">
      <BackToDashboard to={home} />

      <div className="mt-8 max-w-2xl">
        <h1 className="text-[2.4rem] leading-none sm:text-5xl">{isEdit ? 'Edit event' : 'Create event'}</h1>
        <p className="mt-3 text-ink-2">
          {isEdit
            ? 'Changes appear immediately on the main feed and on the event’s page.'
            : 'Fill in the details below. Published events appear immediately on the main feed.'}
        </p>

        {restored && (
          <Notice tone="info" className="mt-6">
            Your unsaved changes were restored.{' '}
            <button type="button" className="link" onClick={discardDraft}>
              Discard them
            </button>
          </Notice>
        )}

        <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-10 space-y-6">
          {chooseClub && (
            <Field label="Club" hint="Which club is this event for?">
              <select
                className="input"
                value={form.club_id || clubs[0].club_id}
                onChange={(e) => setField('club_id', e.target.value)}
              >
                {clubs.map((c) => (
                  <option key={c.club_id} value={c.club_id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label="Title" error={errors.title}>
            <input
              className="input"
              type="text"
              maxLength={200}
              value={form.title}
              onChange={(e) => setField('title', e.target.value)}
              placeholder="e.g. Acoustic Night"
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Category" error={errors.category}>
              <select className="input" value={form.category} onChange={(e) => setField('category', e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Capacity"
              error={errors.capacity}
              hint={
                loadedEvent && loadedEvent.participant_count > 0
                  ? `${loadedEvent.participant_count} already registered.`
                  : 'Maximum number of students.'
              }
            >
              <input
                className="input nums"
                type="number"
                min={loadedEvent ? Math.max(1, loadedEvent.participant_count) : 1}
                max={MAX_CAPACITY}
                step={1}
                inputMode="numeric"
                value={form.capacity}
                onChange={(e) => setField('capacity', e.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="Date" error={errors.date}>
              <input
                className="input"
                type="date"
                min={isEdit ? undefined : campusNow().date}
                value={form.date}
                onChange={(e) => setField('date', e.target.value)}
              />
            </Field>

            <Field label="Start time" error={errors.start_time}>
              <input
                className="input"
                type="time"
                value={form.start_time}
                onChange={(e) => setField('start_time', e.target.value)}
              />
            </Field>

            <Field label="End time" error={errors.end_time}>
              <input
                className="input"
                type="time"
                value={form.end_time}
                onChange={(e) => setField('end_time', e.target.value)}
              />
            </Field>
          </div>

          <Field label="Location" error={errors.location}>
            <input
              className="input"
              type="text"
              maxLength={200}
              value={form.location}
              onChange={(e) => setField('location', e.target.value)}
              placeholder="e.g. Engineering Building B-101"
            />
          </Field>

          <PosterField
            file={posterFile}
            current={posterRemoved ? null : (posterSrc(loadedEvent) ?? copiedPoster)}
            onChoose={(file) => {
              setPosterFile(file);
              setPosterRemoved(false);
            }}
            onRemove={() => {
              setPosterFile(null);
              setPosterRemoved(true);
              setCopiedPoster(null);
            }}
          />

          <Field label="Description" optional error={errors.description} hint="What should students expect or bring?">
            <textarea
              className="input"
              rows={5}
              value={form.description}
              onChange={(e) => setField('description', e.target.value)}
            />
          </Field>

          {formError && <Notice tone="error">{formError}</Notice>}

          <div className="flex flex-col-reverse gap-3 border-t border-rule pt-6 sm:flex-row sm:justify-end">
            <Link to={home} className="btn btn-secondary" onClick={clearDraft}>
              Cancel
            </Link>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? (isEdit ? 'Saving…' : 'Publishing…') : isEdit ? 'Save changes' : 'Publish event'}
            </button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={Boolean(confirmChanges)}
        title="Save these changes?"
        confirmLabel="Save changes"
        cancelLabel="Keep editing"
        tone="primary"
        onCancel={() => setConfirmChanges(null)}
        onConfirm={() => save(confirmChanges.payload)}
      >
        {confirmChanges?.moved && (
          <p>
            {loadedEvent.participant_count} registered{' '}
            {loadedEvent.participant_count === 1 ? 'student is' : 'students are'} expecting the old date, time or place.
            UniPulse does not notify them of changes.
          </p>
        )}
        {confirmChanges?.intoPast && (
          <p className="mt-2">The new date is in the past, so the event will move to Past and close registration.</p>
        )}
      </ConfirmDialog>
    </div>
  );
}

function BackToDashboard({ to }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2 text-[0.95rem] text-ink-2 transition-colors hover:text-ink">
      <IconArrowLeft width={16} height={16} /> {to === '/admin' ? 'Admin panel' : 'Club dashboard'}
    </Link>
  );
}
