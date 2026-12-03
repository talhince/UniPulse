import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { Alert, Capacity, CategoryBadge, FullBadge, Loading, LoadError } from '../components/ui'
import { useAsync } from '../hooks'
import { formatDate, formatTime, googleCalendarUrl, hasEnded } from '../utils'

export default function EventDetails() {
  const { eventId } = useParams()
  // Remount per event so messages never carry over to another one.
  return <Details key={eventId} eventId={eventId} />
}

function Details({ eventId }) {
  const { user, isStudent } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const event = useAsync((signal) => api.event(eventId, signal), `event-${eventId}`)
  const mine = useAsync((signal) => (isStudent ? api.myEvents(signal) : Promise.resolve(null)), 'mine')
  const [busy, setBusy] = useState(null)
  const [notice, setNotice] = useState(null)
  const [joined, setJoined] = useState(false)
  const [inCalendar, setInCalendar] = useState(false)

  const back = (
    <Link to={location.state?.from ?? '/'} className="muted mb-4 inline-block hover:underline">← Geri</Link>
  )

  if (event.error && !event.data) {
    return <>{back}<LoadError error={event.error} onRetry={event.reload} /></>
  }
  if (event.loading) return <Loading />

  const data = event.data
  const ended = hasEnded(data)
  const registered =
    joined || [...(mine.data?.upcoming ?? []), ...(mine.data?.past ?? [])].some((e) => e.event_id === data.event_id)

  const goToLogin = () => navigate('/login', { state: { from: location.pathname } })

  const attend = async () => {
    if (!user) return goToLogin()
    setBusy('attend')
    setNotice(null)
    try {
      await api.attend(data.event_id)
      setJoined(true)
      setNotice({ type: 'success', text: 'Kaydınız alındı. Etkinlikte görüşmek üzere!' })
    } catch (error) {
      if (error.code === 'ALREADY_REGISTERED') setJoined(true)
      setNotice({ type: error.code === 'ALREADY_REGISTERED' ? 'info' : 'error', text: error.message })
    } finally {
      setBusy(null)
      event.reload() // the participant count may have changed either way
    }
  }

  const addToCalendar = async () => {
    if (!user) return goToLogin()
    setBusy('calendar')
    setNotice(null)
    try {
      await api.addToCalendar(data.event_id)
      setInCalendar(true)
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    } finally {
      setBusy(null)
    }
  }

  let attendLabel = 'Attend Event'
  if (busy === 'attend') attendLabel = 'Kaydediliyor…'
  else if (registered) attendLabel = '✓ Kayıtlısınız'
  else if (ended) attendLabel = 'Etkinlik sona erdi'
  else if (data.is_full) attendLabel = 'Kontenjan dolu'

  return (
    <div className="mx-auto max-w-3xl">
      {back}
      <article className="card space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryBadge category={data.category} />
          {data.is_full && !ended && <FullBadge />}
        </div>
        <div>
          <h1 className="text-2xl font-bold break-words">{data.title}</h1>
          <p className="muted">{data.club_name}</p>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="muted">Tarih</dt><dd className="font-medium">{formatDate(data.date)}</dd></div>
          <div><dt className="muted">Saat</dt><dd className="font-medium">{formatTime(data.start_time)} – {formatTime(data.end_time)}</dd></div>
          <div><dt className="muted">Konum</dt><dd className="font-medium break-words">{data.location}</dd></div>
        </dl>
        {data.description && <p className="break-words whitespace-pre-line">{data.description}</p>}
        <Capacity event={data} />

        {user && !isStudent ? (
          <Alert type="info">Etkinliklere yalnızca öğrenci hesaplarıyla katılınabilir.</Alert>
        ) : (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="btn-primary"
              onClick={attend}
              disabled={busy !== null || registered || ended || data.is_full}
            >
              {attendLabel}
            </button>
            <button type="button" className="btn-secondary" onClick={addToCalendar} disabled={busy !== null || inCalendar}>
              {busy === 'calendar' ? 'Ekleniyor…' : inCalendar ? '✓ Takvim kaydı oluşturuldu' : 'Add to Google Calendar'}
            </button>
          </div>
        )}

        {notice && <Alert type={notice.type}>{notice.text}</Alert>}
        {inCalendar && (
          // The backend's Google integration is simulated, so offer a real way to add it.
          <Alert type="info">
            Takvim kaydınız UniPulse'ta saklandı. Otomatik Google senkronizasyonu henüz aktif değil;{' '}
            <a href={googleCalendarUrl(data)} target="_blank" rel="noreferrer" className="font-semibold underline">
              Google Takvim'inize buradan ekleyin
            </a>.
          </Alert>
        )}
      </article>
    </div>
  )
}
