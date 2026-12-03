import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import EventCard from '../components/EventCard'
import { Empty, Loading, LoadError, PageTitle } from '../components/ui'
import { useAsync } from '../hooks'

const TABS = { upcoming: 'Yaklaşan', past: 'Geçmiş' }

export default function MyEvents() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'past' ? 'past' : 'upcoming'
  const mine = useAsync((signal) => api.myEvents(signal), 'my-events')

  return (
    <>
      <PageTitle title="Etkinliklerim" subtitle="Kayıt olduğunuz etkinlikler." />
      <div className="mb-6 flex gap-2" role="tablist">
        {Object.entries(TABS).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setParams(value === 'past' ? { tab: value } : {}, { replace: true })}
          >
            {label}{mine.data ? ` (${mine.data[value].length})` : ''}
          </button>
        ))}
      </div>

      {mine.error ? (
        <LoadError error={mine.error} onRetry={mine.reload} />
      ) : mine.loading ? (
        <Loading />
      ) : mine.data[tab].length === 0 ? (
        <Empty>
          {tab === 'upcoming' ? 'Yaklaşan etkinliğiniz yok. ' : 'Geçmiş etkinliğiniz yok. '}
          <Link to="/" className="underline">Etkinliklere göz atın</Link>
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="tabpanel">
          {mine.data[tab].map((event) => <EventCard key={event.event_id} event={event} />)}
        </div>
      )}
    </>
  )
}
