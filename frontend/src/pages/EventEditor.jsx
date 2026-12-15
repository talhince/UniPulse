import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { eventApi, organizerApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { ConfirmDialog } from '../components/Dialog.jsx';
import { Field } from '../components/Field.jsx';
import { Notice } from '../components/Notice.jsx';
import { PosterField } from '../components/PosterField.jsx';
import { ErrorState, Spinner } from '../components/StateViews.jsx';
import { IconArrowLeft } from '../components/Icons.jsx';
import { CATEGORIES, categoryLabel } from '../lib/categories.js';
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
  const { lang, t } = useLanguage();
  const home = isAdmin ? '/admin' : '/dashboard';
  const clubs = useMyClubs(); // asked for only when there is more than one to choose from
  const chooseClub = !isEdit && clubs?.length > 1;

  useDocumentTitle(isEdit ? t('editor.editTitle') : t('editor.createTitle'));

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

    if (!title) out.title = t('editor.errTitleEmpty');
    else if (title.length > 200) out.title = t('editor.errTitleLong');

    if (!form.category) out.category = t('editor.errCategory');

    if (!form.date) out.date = t('editor.errDateEmpty');
    else if (!isEdit && form.date < now.date) out.date = t('editor.errDatePast');

    if (!form.start_time) out.start_time = t('editor.errStart');
    if (!form.end_time) out.end_time = t('editor.errEnd');
    if (form.start_time && form.end_time) {
      const start = normaliseTime(form.start_time);
      const end = normaliseTime(form.end_time);
      if (end <= start) out.end_time = t('editor.errEndAfterStart');
      else if (!isEdit && form.date === now.date && end <= now.time) {
        out.end_time = t('editor.errEndFuture');
      }
    }

    if (!location) out.location = t('editor.errLocEmpty');
    else if (location.length > 200) out.location = t('editor.errLocLong');

    const cap = Number(form.capacity);
    if (!Number.isInteger(cap) || cap <= 0) out.capacity = t('editor.errCapPos');
    else if (cap > MAX_CAPACITY)
      out.capacity = t('editor.errCapMax', { max: MAX_CAPACITY.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB') });
    else if (loadedEvent && cap < loadedEvent.participant_count) {
      out.capacity = t('editor.errCapBelow', { count: loadedEvent.participant_count });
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
      if (!response.ok) throw new Error(t('editor.posterCopyErr'));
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
      const done = isEdit
        ? t('editor.savedNotice', { title: saved.title })
        : t('editor.publishedNotice', { title: saved.title });
      navigate(home, {
        replace: true,
        state: {
          notice: posterError
            ? { tone: 'error', text: t('editor.posterNotUpdated', { done, err: posterError }) }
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
          <Spinner label={t('details.loading')} />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="shell py-12">
        <BackToDashboard to={home} />
        <div className="mt-8">
          <ErrorState heading="h1" error={loadError} title={t('editor.cantEdit')} />
        </div>
      </div>
    );
  }

  return (
    <div className="shell py-10 sm:py-12">
      <BackToDashboard to={home} />

      <div className="mt-8 max-w-2xl">
        <h1 className="text-[2.4rem] leading-none sm:text-5xl">{isEdit ? t('editor.editTitle') : t('editor.createTitle')}</h1>
        <p className="mt-3 text-ink-2">{isEdit ? t('editor.editSub') : t('editor.createSub')}</p>

        {restored && (
          <Notice tone="info" className="mt-6">
            {t('editor.draftRestored')}
            <button type="button" className="link" onClick={discardDraft}>
              {t('editor.discardDraft')}
            </button>
          </Notice>
        )}

        <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-10 space-y-6">
          {chooseClub && (
            <Field label={t('editor.club')} hint={t('editor.clubHint')}>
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

          <Field label={t('editor.title')} error={errors.title}>
            <input
              className="input"
              type="text"
              maxLength={200}
              value={form.title}
              onChange={(e) => setField('title', e.target.value)}
              placeholder={t('editor.titlePlaceholder')}
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('editor.category')} error={errors.category}>
              <select className="input" value={form.category} onChange={(e) => setField('category', e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {categoryLabel(c.value, lang)}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label={t('editor.capacity')}
              error={errors.capacity}
              hint={
                loadedEvent && loadedEvent.participant_count > 0
                  ? t('editor.capacityRegistered', { count: loadedEvent.participant_count })
                  : t('editor.capacityHint')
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
            <Field label={t('editor.date')} error={errors.date}>
              <input
                className="input"
                type="date"
                min={isEdit ? undefined : campusNow().date}
                value={form.date}
                onChange={(e) => setField('date', e.target.value)}
              />
            </Field>

            <Field label={t('editor.startTime')} error={errors.start_time}>
              <input
                className="input"
                type="time"
                value={form.start_time}
                onChange={(e) => setField('start_time', e.target.value)}
              />
            </Field>

            <Field label={t('editor.endTime')} error={errors.end_time}>
              <input
                className="input"
                type="time"
                value={form.end_time}
                onChange={(e) => setField('end_time', e.target.value)}
              />
            </Field>
          </div>

          <Field label={t('editor.location')} error={errors.location}>
            <input
              className="input"
              type="text"
              maxLength={200}
              value={form.location}
              onChange={(e) => setField('location', e.target.value)}
              placeholder={t('editor.locationPlaceholder')}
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

          <Field label={t('editor.description')} optional error={errors.description} hint={t('editor.descriptionHint')}>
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
              {t('common.cancel')}
            </Link>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? (isEdit ? t('editor.saving') : t('editor.publishing')) : isEdit ? t('editor.saveChanges') : t('editor.publishEvent')}
            </button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={Boolean(confirmChanges)}
        title={t('editor.confirmTitle')}
        confirmLabel={t('editor.saveChanges')}
        cancelLabel={t('editor.confirmCancel')}
        tone="primary"
        onCancel={() => setConfirmChanges(null)}
        onConfirm={() => save(confirmChanges.payload)}
      >
        {confirmChanges?.moved && (
          <p>
            {t(loadedEvent.participant_count === 1 ? 'editor.confirmMovedOne' : 'editor.confirmMovedMany', {
              count: loadedEvent.participant_count,
            })}
          </p>
        )}
        {confirmChanges?.intoPast && <p className="mt-2">{t('editor.confirmIntoPast')}</p>}
      </ConfirmDialog>
    </div>
  );
}

function BackToDashboard({ to }) {
  const { t } = useLanguage();
  return (
    <Link to={to} className="inline-flex items-center gap-2 text-[0.95rem] text-ink-2 transition-colors hover:text-ink">
      <IconArrowLeft width={16} height={16} /> {to === '/admin' ? t('nav.admin') : t('nav.dashboard')}
    </Link>
  );
}
