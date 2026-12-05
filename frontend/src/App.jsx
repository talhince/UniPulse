import { Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import { RequireAuth } from './components/RequireAuth.jsx';
import LoginRegister from './pages/LoginRegister.jsx';
import EventFeed from './pages/EventFeed.jsx';
import EventDetails from './pages/EventDetails.jsx';
import MyEvents from './pages/MyEvents.jsx';
import ClubDashboard from './pages/ClubDashboard.jsx';
import EventEditor from './pages/EventEditor.jsx';
import WordleGame from './pages/WordleGame.jsx';
import NotFound from './pages/NotFound.jsx';

/**
 * Pages from the D3 SDD component diagram:
 * Login / Register, Event Feed, Event Details, My Events, Club Dashboard, Wordle Game.
 * The feed and event details are public (D3 "LoggedOut: show public event feed").
 */
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<EventFeed />} />
        <Route path="events/:eventId" element={<EventDetails />} />
        <Route path="login" element={<LoginRegister />} />
        <Route
          path="my-events"
          element={
            <RequireAuth role="STUDENT">
              <MyEvents />
            </RequireAuth>
          }
        />
        <Route
          path="dashboard"
          element={
            <RequireAuth role="ORGANIZER">
              <ClubDashboard />
            </RequireAuth>
          }
        />
        <Route
          path="dashboard/new"
          element={
            <RequireAuth role="ORGANIZER">
              <EventEditor />
            </RequireAuth>
          }
        />
        <Route
          path="dashboard/events/:eventId/edit"
          element={
            <RequireAuth role="ORGANIZER">
              <EventEditor />
            </RequireAuth>
          }
        />
        <Route
          path="wordle"
          element={
            <RequireAuth>
              <WordleGame />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
