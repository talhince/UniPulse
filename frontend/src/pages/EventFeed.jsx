import { useSearchParams } from 'react-router-dom'
import { api } from '../api'
import EventCard from '../components/EventCard'
import { Empty, Loading, LoadError, PageTitle } from '../components/ui'
import { useAsync } from '../hooks'
import { CATEGORIES } from '../utils'

export default function EventFeed() {
  // Filters live in the URL, so they survive "back" from the detail page.
  const [params, setParams] = useSearchParams()
  const filters = {
    date: params.get('date') ?? '',
    category: params.get('category') ?? '',
    club_id: params.get('club_id') ?? '',
  }
  const events = useAsync((signal) => api.events(filters, signal), JSON.stringify(filters))
  const clubs = useAsync((signal) => api.clubs(signal), 'clubs')
  const filtered = Object.values(filters).some(Boolean)

  const setFilter = (name, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }

  const retry = () => {
    events.reload()
    clubs.reload()
  }

  return (
    <>
      <PageTitle title="Etkinlikler" subtitle="Kampüsteki kulüp etkinliklerini keşfet." />
      <div className="card mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="label">
          Tarih
          <input type="date" className="input" value={filters.date} onChange={(e) => setFilter('date', e.target.value)} />
        </label>
        <label className="label">
          Kategori
          <select className="input" value={filters.category} onChange={(e) => setFilter('category', e.target.value)}>
            <option value="">Tümü</option>
            {Object.entries(CATEGORIES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="label">
          Kulüp
          <select className="input" value={filters.club_id} onChange={(e) => setFilter('club_id', e.target.value)}>
            <option value="">Tümü</option>
            {clubs.data?.map((club) => (
              <option key={club.club_id} value={club.club_id}>{club.name}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-secondary self-end" disabled={!filtered} onClick={() => setParams({}, { replace: true })}>
          Filtreleri temizle
        </button>
      </div>

      {events.error ? (
        <LoadError error={events.error} onRetry={retry} />
      ) : events.loading ? (
        <Loading />
      ) : events.data.length === 0 ? (
        <Empty>{filtered ? 'Bu filtrelere uyan etkinlik yok.' : 'Henüz etkinlik yok.'}</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.data.map((event) => <EventCard key={event.event_id} event={event} />)}
        </div>
      )}
    </>
  )
}
