import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { Alert } from '../components/ui'

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/

// Return to where the user came from, unless that page belongs to the other role.
function destination(user, from) {
  const home = user.role === 'ORGANIZER' ? '/dashboard' : '/'
  if (!from || from.startsWith('/login')) return home
  if (from === '/my-events' && user.role !== 'STUDENT') return home
  if (from === '/dashboard' && user.role !== 'ORGANIZER') return home
  return from
}

export default function AuthPage() {
  const { user, login } = useAuth()
  const location = useLocation()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ full_name: '', email: '', password: '', kvkk_accepted: false })
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const registering = mode === 'register'

  if (user) return <Navigate to={destination(user, location.state?.from)} replace />

  const update = (event) => {
    const { name, type, value, checked } = event.target
    setForm((previous) => ({ ...previous, [name]: type === 'checkbox' ? checked : value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    setError(null)
    if (registering && !PASSWORD_RULE.test(form.password)) {
      setError('Şifre en az 1 büyük harf, 1 küçük harf ve 1 rakam içermelidir.')
      return
    }
    setBusy(true)
    try {
      if (registering) await api.register(form)
      await login(form.email, form.password)
    } catch (caught) {
      setError(caught.message)
      setBusy(false)
    }
  }

  const tab = (value, label) => (
    <button
      type="button"
      className={`flex-1 border-b-2 pb-2 text-sm font-semibold ${
        mode === value ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent muted'
      }`}
      aria-pressed={mode === value}
      onClick={() => {
        setMode(value)
        setError(null)
      }}
    >
      {label}
    </button>
  )

  return (
    <div className="card mx-auto max-w-md">
      <div className="mb-5 flex">
        {tab('login', 'Giriş Yap')}
        {tab('register', 'Öğrenci Kaydı')}
      </div>
      <form onSubmit={submit} className="space-y-4">
        {registering && (
          <label className="label">
            Ad Soyad
            <input className="input" name="full_name" value={form.full_name} onChange={update} required maxLength={120} autoComplete="name" />
          </label>
        )}
        <label className="label">
          E-posta
          <input className="input" type="email" name="email" value={form.email} onChange={update} required autoComplete="email" />
        </label>
        <label className="label">
          Şifre
          <input className="input" type="password" name="password" value={form.password} onChange={update} required autoComplete={registering ? 'new-password' : 'current-password'} />
        </label>
        {registering && (
          <>
            <p className="muted">En az 1 büyük harf, 1 küçük harf ve 1 rakam.</p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="kvkk_accepted" checked={form.kvkk_accepted} onChange={update} required className="mt-1" />
              <span>KVKK aydınlatma metnini okudum, kişisel verilerimin işlenmesini onaylıyorum.</span>
            </label>
          </>
        )}
        {error && <Alert>{error}</Alert>}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? 'Lütfen bekleyin…' : registering ? 'Kayıt Ol' : 'Giriş Yap'}
        </button>
        {registering && <p className="muted text-center">Organizatör hesapları sistem yöneticisi tarafından açılır.</p>}
      </form>
    </div>
  )
}
