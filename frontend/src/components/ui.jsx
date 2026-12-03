import { CATEGORIES } from '../utils'

export function PageTitle({ title, subtitle, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="muted mt-1">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

const ALERT_STYLES = {
  error: 'border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200',
  success: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  info: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-200',
}

export function Alert({ type = 'error', children, className = '' }) {
  return (
    <div role={type === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${ALERT_STYLES[type]} ${className}`}>
      {children}
    </div>
  )
}

export function Loading() {
  return <p className="muted py-10 text-center" role="status">Yükleniyor…</p>
}

export function Empty({ children }) {
  return <div className="card muted text-center">{children}</div>
}

export function LoadError({ error, onRetry }) {
  return (
    <Alert className="flex flex-wrap items-center justify-between gap-3">
      <span>{error.message}</span>
      <button type="button" className="btn-secondary" onClick={onRetry}>Tekrar dene</button>
    </Alert>
  )
}

const CATEGORY_STYLES = {
  TECHNOLOGY: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  MUSIC: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-300',
  SPORTS: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  CAREER: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  ARTS: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  ACADEMIC: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
}

export function Badge({ className = '', children }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${className}`}>{children}</span>
}

export function CategoryBadge({ category }) {
  return <Badge className={CATEGORY_STYLES[category]}>{CATEGORIES[category] ?? category}</Badge>
}

export function FullBadge() {
  return <Badge className="bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">Kontenjan dolu</Badge>
}

export function Capacity({ event }) {
  const percent = Math.min(100, (event.participant_count / event.capacity) * 100)
  return (
    <div>
      <p className="muted">{event.participant_count} / {event.capacity} katılımcı</p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" aria-hidden="true">
        <div className={`h-full ${event.is_full ? 'bg-red-500' : 'bg-indigo-500'}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
