/**
 * Clear, descriptive English messages for every error code the API can return
 * (SRS usability requirement: "Clear and descriptive error messages shall be
 * displayed when an action fails"). Server messages are Turkish, so the UI maps
 * contract codes to its own copy instead of showing them verbatim.
 */
const MESSAGES = {
  // contract codes (/api-contract.json)
  EVENT_FULL: 'This event is full, so registration is closed.',
  EVENT_ENDED: 'This event has already ended, so registration is closed.',
  NOT_REGISTERED: 'You’re not registered for this event.',
  ALREADY_REGISTERED: 'You are already registered for this event.',
  INVALID_GUESS: 'Your guess needs exactly five letters.',
  ALREADY_IN_CLUB: 'This organizer is already in that club.',
  LAST_CLUB: 'An organizer must stay in at least one club.',
  CLUB_EXISTS: 'A club with that name already exists.',
  CLUB_IN_USE: 'Move or delete the club’s organizers and events first.',
  CLUB_NOT_FOUND: 'That club no longer exists.',
  ADMIN_ONLY: 'This needs an SKS admin account.',
  EVENT_CANCELLED: 'This event was cancelled.',
  ALREADY_CANCELLED: 'This event is already cancelled.',
  USER_NOT_FOUND: 'That account no longer exists.',
  INVALID_IMAGE: 'The poster must be a JPG, PNG or WEBP image.',
  IMAGE_TOO_LARGE: 'The poster is too large (2 MB at most).',
  NOT_IN_WORD_LIST: 'Not in the word list. Try a real English word.',
  GAME_OVER: 'Today’s game is finished. A new word arrives tomorrow.',
  KVKK_REQUIRED: 'Please accept the privacy notice (KVKK) first.',
  STUDENT_ONLY: 'This action is only available to student accounts.',
  EVENT_NOT_FOUND: 'We couldn’t find this event. It may have been cancelled by its organizer.',
  NOT_AUTHENTICATED: 'Please log in to continue.',
  INVALID_TOKEN: 'Your session has expired. Please log in again.',
  // additional backend codes
  INVALID_CREDENTIALS: 'Wrong email or password.',
  EMAIL_TAKEN: 'An account with this email already exists. Try logging in instead.',
  ORGANIZER_ONLY: 'This action is only available to club organizers.',
  NOT_CLUB_ORGANIZER: 'You can only manage your own club’s events.',
  CAPACITY_BELOW_PARTICIPANTS: 'Capacity can’t be lower than the number of students already registered.',
  // client-side
  NETWORK_ERROR: 'We can’t reach the UniPulse server right now. Check your connection and try again.',
  VALIDATION_ERROR: 'Some details need another look. Check the highlighted fields.',
};

/** @param {unknown} error an ApiError (or anything thrown) */
export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  if (MESSAGES[error.code]) return MESSAGES[error.code];
  if (error.status >= 500) return 'The server ran into a problem. Please try again in a moment.';
  return fallback;
}

/**
 * English copy for a 422 field error. Client-side validation mirrors the backend
 * rules, so these only show up if the two ever drift apart.
 */
const FIELD_MESSAGES = {
  full_name: 'Enter your full name (up to 120 characters).',
  email: 'Enter a valid email address.',
  password: 'Use at least one uppercase letter, one lowercase letter and one number (max 72 bytes).',
  kvkk_accepted: 'Please accept the privacy notice to create an account.',
  title: 'Enter a title (up to 200 characters).',
  description: 'Check the description.',
  category: 'Choose a category.',
  date: 'Enter a valid date.',
  start_time: 'Enter a valid start time.',
  end_time: 'Enter a valid end time.',
  location: 'Enter a location (up to 200 characters).',
  capacity: 'Capacity must be a whole number greater than 0.',
};

/** Maps ApiError.fields (backend names) to English messages keyed by the same names. */
export function fieldErrors(error) {
  if (!error?.fields) return {};
  const out = {};
  for (const [field, raw] of Object.entries(error.fields)) {
    if (field === '_form') {
      out._form = /end_time/.test(raw) ? 'The end time must be after the start time.' : MESSAGES.VALIDATION_ERROR;
    } else {
      out[field] = FIELD_MESSAGES[field] || 'Check this field.';
    }
  }
  return out;
}
