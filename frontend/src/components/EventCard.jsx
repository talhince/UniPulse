import { Link, useLocation } from 'react-router-dom'
import { formatDate, formatTime, hasEnded } from '../utils'
import { Badge, Capacity, CategoryBadge, FullBadge } from './ui'

export default function EventCard({ event }) {
  const location = useLocation()
  return (
    <Link
      to={`/events/${event.event_id}`}
      state={{ from: location.pathname + location.search }}
      className="card flex flex-col gap-3 transition hover:border-indigo-400 hover:shadow-md dark:hover:border-indigo-500"
    >
      <div className="flex flex-wrap items-center gap-2">
        <CategoryBadge category={event.category} />
        {hasEnded(event) ? (
          <Badge className="bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">Sona erdi</Badge>
        ) : (
          event.is_full && <FullBadge />
        )}
      </div>
      <div>
        <h2 className="text-lg font-semibold break-words">{event.title}</h2>
        <p className="muted">{event.club_name}</p>
      </div>
      <div className="text-sm">
        <p>📅 {formatDate(event.date)}</p>
        <p>🕒 {formatTime(event.start_time)} – {formatTime(event.end_time)}</p>
        <p className="break-words">📍 {event.location}</p>
      </div>
      <div className="mt-auto">
        <Capacity event={event} />
      </div>
    </Link>
  )
}
