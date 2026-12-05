/**
 * Google Calendar "integration link" (SRS FR-5).
 *
 * The backend records a CalendarEntry through GoogleCalendarService
 * (POST /events/{id}/calendar). The SRS also says the user confirms the save on
 * Google Calendar, so the UI opens Google's event template with the details
 * pre-filled and the student presses "Save" there.
 */
import { CAMPUS_TIMEZONE, normaliseTime } from './time.js';

const compact = (date, time) => `${date.replace(/-/g, '')}T${normaliseTime(time).replace(/:/g, '')}`;

export function googleCalendarUrl(event) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    // Floating times + ctz: Google interprets them in campus time, like the backend.
    dates: `${compact(event.date, event.start_time)}/${compact(event.date, event.end_time)}`,
    ctz: CAMPUS_TIMEZONE,
    location: event.location || '',
    details: [event.description, `Organised by ${event.club_name} · via UniPulse`].filter(Boolean).join('\n\n'),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
