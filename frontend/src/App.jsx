import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth'
import Layout from './components/Layout'
import { Empty } from './components/ui'
import AuthPage from './pages/AuthPage'
import ClubDashboard from './pages/ClubDashboard'
import EventDetails from './pages/EventDetails'
import EventFeed from './pages/EventFeed'
import MyEvents from './pages/MyEvents'
import WordleGame from './pages/WordleGame'

// UI convenience only; the backend enforces the real authorisation.
function RequireAuth({ role, children }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (role && user.role !== role) return <Empty>Bu sayfaya erişim yetkiniz yok. <Link to="/" className="underline">Etkinliklere dön</Link></Empty>
  return children
}

export default function App() {
  const { user } = useAuth()
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<EventFeed />} />
        <Route path="login" element={<AuthPage />} />
        <Route path="events/:eventId" element={<EventDetails key={user?.user_id ?? 'guest'} />} />
        <Route path="my-events" element={<RequireAuth role="STUDENT"><MyEvents /></RequireAuth>} />
        <Route path="dashboard" element={<RequireAuth role="ORGANIZER"><ClubDashboard /></RequireAuth>} />
        <Route path="wordle" element={<RequireAuth><WordleGame key={user?.user_id} /></RequireAuth>} />
        <Route path="*" element={<Empty>Sayfa bulunamadı. <Link to="/" className="underline">Ana sayfa</Link></Empty>} />
      </Route>
    </Routes>
  )
}
