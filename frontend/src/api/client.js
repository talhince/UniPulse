/**
 * Thin fetch wrapper for the UniPulse REST API.
 *
 * - Base URL comes from VITE_API_URL and defaults to the `baseUrl` in /api-contract.json.
 * - Adds the JWT as a Bearer token when a session exists.
 * - Normalises every failure into an ApiError carrying the contract error `code`
 *   ({ detail: { code, message } }), FastAPI validation errors (422) or network errors.
 */
import { readSession } from '../lib/storage.js';

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api').replace(
  /\/+$/,
  '',
);

export class ApiError extends Error {
  /**
   * @param {number} status   HTTP status (0 for network failures)
   * @param {string} code     contract error code, e.g. EVENT_FULL
   * @param {string} message  server message (may be Turkish; the UI maps codes to English)
   * @param {Record<string,string>} [fields] field name -> server message (422 only)
   */
  constructor(status, code, message, fields = {}) {
    super(message || code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

// AuthContext registers a handler so an expired/invalid token ends the session everywhere.
let unauthorizedHandler = null;
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

/** Turns FastAPI's 422 `detail` array into { field: message }. */
function parseValidationErrors(detail) {
  const fields = {};
  for (const item of detail) {
    const loc = Array.isArray(item?.loc) ? item.loc : [];
    // loc looks like ["body", "capacity"]; model-level errors are just ["body"].
    const field = loc.length > 1 ? String(loc[loc.length - 1]) : '_form';
    if (!fields[field]) fields[field] = item?.msg || 'Invalid value';
  }
  return fields;
}

/**
 * @param {string} path  path below the base URL, e.g. "/events"
 * @param {{ method?: string, body?: unknown, auth?: boolean, signal?: AbortSignal }} [options]
 */
export async function request(path, { method = 'GET', body, auth = true, signal } = {}) {
  const headers = { Accept: 'application/json' };
  const isFile = body instanceof Blob; // posters are sent as they are
  if (body !== undefined) headers['Content-Type'] = isFile ? body.type : 'application/json';

  const token = auth ? readSession()?.token : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined || isFile ? body : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Network request failed');
  }

  if (response.status === 204) return null;

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (response.ok) return data;

  const detail = data?.detail;
  let error;
  if (detail && typeof detail === 'object' && !Array.isArray(detail) && detail.code) {
    error = new ApiError(response.status, detail.code, detail.message);
  } else if (Array.isArray(detail)) {
    error = new ApiError(response.status, 'VALIDATION_ERROR', 'Validation failed', parseValidationErrors(detail));
  } else {
    error = new ApiError(response.status, `HTTP_${response.status}`, typeof detail === 'string' ? detail : '');
  }

  // A rejected token means the session is over (expired, revoked or user removed).
  if (response.status === 401 && token && unauthorizedHandler) unauthorizedHandler(error);

  // Reopens the privacy notice (see OrganizerPrivacy) when an action was refused for lack of it.
  if (error.code === 'KVKK_REQUIRED') window.dispatchEvent(new Event('unipulse:kvkk'));

  throw error;
}
