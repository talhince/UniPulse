import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import EventForm from '../components/EventForm'
import { Alert, Badge, Capacity, CategoryBadge, Empty, FullBadge, Loading, LoadError, PageTitle } from '../components/ui'
import { useAsync } from '../hooks'
import { formatDate, formatTime, hasEnded } from '../utils'

const POLL_MS = 5000

export default function ClubDashboard() {
  const { user } = useAuth()
  const events = useAsync((signal) => api.events({ club_id: user.club_id }, signal), `club-${user.club_id}`, { pollMs: POLL_MS })
  const clubs = useAsync((signal) => api.clubs(signal), 'clubs')
  const [editing, setEditing] = useState(null) // null | 'new' | event
  const [notice, setNotice] = useState(null)
  const [deletingId, setDeletingId] = useState(null)

  const clubName = clubs.data?.find((club) => club.club_id === user.club_id)?.name
  const total = events.data?.reduce((sum, event) => sum + event.participant_count, 0)

  const open = (target) => {
    setEditing(target)
    setNotice(null)
  }

  const save = async (body) => {
    if (editing === 'new') await api.createEvent(body)
    else await api.updateEvent(editing.event_id, body)
    setNotice({ type: 'success', text: editing === 'new' ? 'Etkinlik oluşturuldu.' : 'Etkinlik güncellendi.' })
    setEditing(null)
    events.reload()
  }

  const remove = async (event) => {
    if (!window.confirm(`"${event.title}" silinsin mi? Katılım ve takvim kayıtları da silinir.`)) return
    setDeletingId(event.event_id)
    setNotice(null)
    try {
      await api.deleteEvent(event.event_id)
      setNotice({ type: 'success', text: 'Etkinlik silindi.' })
      if (editing?.event_id === event.event_id) setEditing(null)
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    } finally {
      setDeletingId(null)
      events.reload()
    }
  }

  return (
    <>
      <PageTitle
        title="Kulüp Paneli"
        subtitle={[clubName, events.data && `${events.data.length} etkinlik`, events.data && `${total} katılım`].filter(Boolean).join(' · ')}
      >
        <button type="button" className="btn-primary" onClick={() => open('new')}>+ Yeni etkinlik</button>
      </PageTitle>

      <p className="muted mb-4">● Katılımcı sayıları {POLL_MS / 1000} saniyede bir güncellenir.</p>
      {notice && <Alert type={notice.type} className="mb-4">{notice.text}</Alert>}

      {editing && (
        <EventForm
          key={editing === 'new' ? 'new' : editing.event_id}
          event={editing === 'new' ? null : editing}
          onSubmit={save}
          onCancel={() => setEditing(null)}
        />
      )}

      {events.error && <div className="mb-4"><LoadError error={events.error} onRetry={events.reload} /></div>}
      {events.loading ? (
        <Loading />
      ) : events.data?.length === 0 ? (
        <Empty>Kulübünüzün henüz etkinliği yok.</Empty>
      ) : (
        <ul className="space-y-3">
          {events.data?.map((event) => (
            <li key={event.event_id} className="card flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1 basis-64">
                <div className="flex flex-wrap items-center gap-2">
                  <CategoryBadge category={event.category} />
                  {hasEnded(event) ? (
                    <Badge className="bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">Sona erdi</Badge>
                  ) : (
                    event.is_full && <FullBadge />
                  )}
                </div>
                <Link to={`/events/${event.event_id}`} state={{ from: '/dashboard' }} className="mt-1 block font-semibold break-words hover:underline">
                  {event.title}
                </Link>
                <p className="muted">{formatDate(event.date)} · {formatTime(event.start_time)}–{formatTime(event.end_time)} · {event.location}</p>
              </div>
              <div className="w-44"><Capacity event={event} /></div>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary" onClick={() => open(event)}>Düzenle</button>
                <button type="button" className="btn-danger" disabled={deletingId === event.event_id} onClick={() => remove(event)}>Sil</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
