import { useEffect, useRef, useState } from 'react'
import { CATEGORIES, campusToday, formatTime } from '../utils'
import { Alert } from './ui'

function initialValues(event) {
  if (!event) {
    return { title: '', description: '', category: 'TECHNOLOGY', date: campusToday(), start_time: '14:00', end_time: '16:00', location: '', capacity: '50' }
  }
  return {
    title: event.title,
    description: event.description ?? '',
    category: event.category,
    date: event.date,
    start_time: formatTime(event.start_time),
    end_time: formatTime(event.end_time),
    location: event.location,
    capacity: String(event.capacity),
  }
}

/** Create (event = null) or edit form. `onSubmit` receives the api-contract body. */
export default function EventForm({ event, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => initialValues(event))
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const formRef = useRef(null)

  useEffect(() => {
    formRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const update = (e) => setForm((previous) => ({ ...previous, [e.target.name]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    if (form.end_time <= form.start_time) {
      setError('Bitiş saati başlangıç saatinden sonra olmalıdır.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSubmit({
        ...form,
        title: form.title.trim(),
        location: form.location.trim(),
        description: form.description.trim() || null,
        capacity: Number(form.capacity),
      })
    } catch (caught) {
      setError(caught.message)
      setBusy(false)
    }
  }

  const field = (name, label, props) => (
    <label className="label">
      {label}
      <input className="input" name={name} value={form[name]} onChange={update} required {...props} />
    </label>
  )

  return (
    <form ref={formRef} onSubmit={submit} className="card mb-6 grid gap-4 sm:grid-cols-2">
      <h2 className="text-lg font-semibold sm:col-span-2">{event ? 'Etkinliği düzenle' : 'Yeni etkinlik'}</h2>
      {field('title', 'Başlık', { maxLength: 200 })}
      <label className="label">
        Kategori
        <select className="input" name="category" value={form.category} onChange={update}>
          {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {field('date', 'Tarih', { type: 'date' })}
      {field('location', 'Konum', { maxLength: 200 })}
      {field('start_time', 'Başlangıç', { type: 'time' })}
      {field('end_time', 'Bitiş', { type: 'time' })}
      {field('capacity', 'Kapasite', { type: 'number', min: Math.max(1, event?.participant_count ?? 1), max: 1000000, step: 1 })}
      <label className="label sm:col-span-2">
        Açıklama
        <textarea className="input" name="description" rows={3} value={form.description} onChange={update} />
      </label>
      {error && <Alert className="sm:col-span-2">{error}</Alert>}
      <div className="flex gap-3 sm:col-span-2">
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>Vazgeç</button>
      </div>
    </form>
  )
}
