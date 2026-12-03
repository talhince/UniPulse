// The only module that talks to the backend. Endpoints follow /api-contract.json.
const BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api').replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

let token = null
let onSessionExpired = () => {}

export function setToken(value) {
  token = value
}

export function setSessionExpiredHandler(handler) {
  onSessionExpired = handler
}

// Business errors are { detail: { code, message } }; validation errors (422) are a list.
function toApiError(status, body) {
  const detail = body?.detail
  if (Array.isArray(detail)) {
    const message = detail
      .map((item) => {
        const text = String(item.msg).replace(/^Value error, /, '')
        const field = item.loc?.at(-1)
        return typeof field === 'string' && field !== 'body' ? `${field}: ${text}` : text
      })
      .join(' ')
    return new ApiError(status, 'VALIDATION_ERROR', message)
  }
  return new ApiError(status, detail?.code ?? 'UNKNOWN', detail?.message ?? `İstek başarısız oldu (${status}).`)
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = {}
  const sentToken = token
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`

  let response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError(0, 'NETWORK_ERROR', 'Sunucuya ulaşılamıyor. Backend çalışıyor mu?')
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const error = toApiError(response.status, data)
    // Only if the rejected token is still the current one (not a late reply after re-login).
    if (sentToken && sentToken === token && ['INVALID_TOKEN', 'NOT_AUTHENTICATED'].includes(error.code)) {
      onSessionExpired()
    }
    throw error
  }
  return data
}

function query(params) {
  const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value))
  return search.size ? `?${search}` : ''
}

export const api = {
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  clubs: (signal) => request('/clubs', { signal }),
  events: (filters = {}, signal) => request(`/events${query(filters)}`, { signal }),
  event: (id, signal) => request(`/events/${encodeURIComponent(id)}`, { signal }),
  createEvent: (data) => request('/events', { method: 'POST', body: data }),
  updateEvent: (id, data) => request(`/events/${id}`, { method: 'PUT', body: data }),
  deleteEvent: (id) => request(`/events/${id}`, { method: 'DELETE' }),
  attend: (id) => request(`/events/${id}/attend`, { method: 'POST' }),
  addToCalendar: (id) => request(`/events/${id}/calendar`, { method: 'POST' }),
  myEvents: (signal) => request('/students/me/events', { signal }),
  wordleGuess: (guess) => request('/wordle/guess', { method: 'POST', body: { guess } }),
  wordleStats: (signal) => request('/wordle/stats', { signal }),
}
