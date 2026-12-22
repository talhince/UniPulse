/**
 * One function per endpoint in /api-contract.json, grouped like the backend
 * services/controllers in the D3 SDD (AuthService, EventController,
 * RegistrationService, GoogleCalendarService, GameController).
 */
import { request } from './client.js';

export const authApi = {
  /** POST /auth/register -> UserOut. Public registration always creates a STUDENT. */
  register: ({ fullName, email, password, kvkkAccepted }) =>
    request('/auth/register', {
      method: 'POST',
      auth: false,
      body: { full_name: fullName, email, password, kvkk_accepted: kvkkAccepted },
    }),

  /** POST /auth/login -> { access_token, role, user } */
  login: ({ email, password }) =>
    request('/auth/login', { method: 'POST', auth: false, body: { email, password } }),
};

export const clubApi = {
  /** GET /clubs -> [{ club_id, name }] */
  list: (signal) => request('/clubs', { auth: false, signal }),

  /** GET /clubs/ratings -> [{ club_id, average, count }] */
  ratings: (signal) => request('/clubs/ratings', { auth: false, signal }),

  /** POST /clubs/{club_id}/follow (Student JWT) -> 204 */
  follow: (clubId) => request(`/clubs/${clubId}/follow`, { method: 'POST' }),

  /** DELETE /clubs/{club_id}/follow (Student JWT) -> 204 */
  unfollow: (clubId) => request(`/clubs/${clubId}/follow`, { method: 'DELETE' }),

  /** PUT /clubs/{club_id}/rating (Student JWT) -> { club_id, average, count, my_score } */
  rate: (clubId, score) => request(`/clubs/${clubId}/rating`, { method: 'PUT', body: { score } }),

  /** DELETE /clubs/{club_id}/rating (Student JWT) -> { club_id, average, count, my_score: null } */
  unrate: (clubId) => request(`/clubs/${clubId}/rating`, { method: 'DELETE' }),

  /** GET /students/me/clubs (Student JWT) -> { followed_club_ids, ratings } */
  myEngagement: (signal) => request('/students/me/clubs', { signal }),
};

export const eventApi = {
  /**
   * GET /events?date=&category=&club_id=
   * The feed loads the full list once and filters on the client (SRS FR-3, D3 EventFilter);
   * the organizer dashboard uses the club_id parameter.
   */
  list: ({ date, category, clubId } = {}, signal) => {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (category) params.set('category', category);
    if (clubId) params.set('club_id', String(clubId));
    const query = params.toString();
    return request(`/events${query ? `?${query}` : ''}`, { auth: false, signal });
  },

  /** GET /events/{event_id} */
  get: (eventId, signal) => request(`/events/${eventId}`, { auth: false, signal }),

  /** POST /events (Organizer JWT) */
  create: (payload) => request('/events', { method: 'POST', body: payload }),

  /** PUT /events/{event_id} (Organizer JWT) */
  update: (eventId, payload) => request(`/events/${eventId}`, { method: 'PUT', body: payload }),

  /** DELETE /events/{event_id} (Organizer JWT) -> 204 */
  remove: (eventId) => request(`/events/${eventId}`, { method: 'DELETE' }),

  /** PUT /events/{event_id}/image (Organizer JWT): raw JPEG/PNG/WEBP */
  setImage: (eventId, file) => request(`/events/${eventId}/image`, { method: 'PUT', body: file }),

  /** GET /events/{event_id}/participants (club Organizer or Admin) */
  participants: (eventId, signal) => request(`/events/${eventId}/participants`, { signal }),

  /** DELETE /events/{event_id}/image (Organizer JWT) */
  removeImage: (eventId) => request(`/events/${eventId}/image`, { method: 'DELETE' }),
};

export const registrationApi = {
  /** POST /events/{event_id}/attend (Student JWT) -> { registration_id, participant_count } */
  attend: (eventId) => request(`/events/${eventId}/attend`, { method: 'POST' }),

  /** DELETE /events/{event_id}/attend (Student JWT) -> { participant_count } */
  cancel: (eventId) => request(`/events/${eventId}/attend`, { method: 'DELETE' }),

  /** DELETE /students/me/notices/{notice_id} (Student JWT) -> 204 */
  dismissNotice: (noticeId) => request(`/students/me/notices/${noticeId}`, { method: 'DELETE' }),

  /** GET /students/me/events (Student JWT) -> { upcoming, past, cancelled } */
  myEvents: (signal) => request('/students/me/events', { signal }),
};

/** Cancellations of the organizer's club events by SKS. */
export const organizerApi = {
  privacy: () => request('/organizers/me/privacy'),
  acceptPrivacy: () => request('/organizers/me/privacy/accept', { method: 'POST' }),
  myClubs: (signal) => request('/organizers/me/clubs', { signal }),
  notifications: (signal) => request('/organizers/me/notifications', { signal }),
  markSeen: (eventId) => request(`/organizers/me/notifications/${eventId}/seen`, { method: 'POST' }),
};

/** SKS admin only. */
export const adminApi = {
  events: (signal) => request('/admin/events', { signal }),
  cancel: (eventId, reason) => request(`/admin/events/${eventId}/cancel`, { method: 'POST', body: { reason } }),
  restore: (eventId) => request(`/admin/events/${eventId}/cancel`, { method: 'DELETE' }),
  clubs: (signal) => request('/admin/clubs', { signal }),
  createClub: (name) => request('/admin/clubs', { method: 'POST', body: { name } }),
  renameClub: (clubId, name) => request(`/admin/clubs/${clubId}`, { method: 'PUT', body: { name } }),
  deleteClub: (clubId) => request(`/admin/clubs/${clubId}`, { method: 'DELETE' }),
  addToClub: (clubId, userId) =>
    request(`/admin/clubs/${clubId}/organizers`, { method: 'POST', body: { user_id: userId } }),
  removeFromClub: (clubId, userId) => request(`/admin/clubs/${clubId}/organizers/${userId}`, { method: 'DELETE' }),
  organizers: (signal) => request('/admin/organizers', { signal }),
  createOrganizer: (body) => request('/admin/organizers', { method: 'POST', body }),
  resetPassword: (userId, password) =>
    request(`/admin/organizers/${userId}/password`, { method: 'PUT', body: { password } }),
  deleteOrganizer: (userId) => request(`/admin/organizers/${userId}`, { method: 'DELETE' }),
  students: (signal) => request('/admin/students', { signal }),
  deleteStudent: (userId) => request(`/admin/students/${userId}`, { method: 'DELETE' }),
};

export const calendarApi = {
  /** POST /events/{event_id}/calendar (Student JWT) -> { entry_id, google_event_id } (201 or 200) */
  add: (eventId) => request(`/events/${eventId}/calendar`, { method: 'POST' }),
};

export const wordleApi = {
  /** POST /wordle/guess (JWT) -> { result, status, attempts } */
  guess: (guess) => request('/wordle/guess', { method: 'POST', body: { guess } }),

  /** GET /wordle/today (JWT) -> { guesses: [{ guess, result }], status, attempts } */
  today: (signal) => request('/wordle/today', { signal }),

  /** GET /wordle/stats (JWT) -> { played, win_rate, streak, top3 } */
  stats: (signal) => request('/wordle/stats', { signal }),
};
