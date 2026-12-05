/**
 * Date/time helpers.
 *
 * The backend stores event dates and times as naive values in campus time
 * (APP_TIMEZONE = Europe/Istanbul) and decides "ended" with
 * `datetime.combine(date, end_time) <= now_local()`. These helpers mirror that
 * rule so the UI never disagrees with the server, whatever the visitor's own timezone.
 */
export const CAMPUS_TIMEZONE = 'Europe/Istanbul';

const pad = (n) => String(n).padStart(2, '0');

/** Current campus wall-clock time as { date: 'YYYY-MM-DD', time: 'HH:MM:SS' }. */
export function campusNow(at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: CAMPUS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}:${parts.second}` };
}

/** "14:00:00" or "14:00" -> "14:00:00" */
export function normaliseTime(value) {
  if (!value) return '';
  const [h = '00', m = '00', s = '00'] = String(value).split(':');
  return `${pad(Number(h))}:${pad(Number(m))}:${pad(Number(s.slice(0, 2)))}`;
}

/** "14:00:00" -> "14:00" */
export const shortTime = (value) => normaliseTime(value).slice(0, 5);

/** Same rule as backend `has_ended`: the event is over once its end time has passed. */
export function hasEnded(event, now = campusNow()) {
  return `${event.date}T${normaliseTime(event.end_time)}` <= `${now.date}T${now.time}`;
}

/** True while the event is running (started, not yet ended). */
export function isHappeningNow(event, now = campusNow()) {
  const current = `${now.date}T${now.time}`;
  return `${event.date}T${normaliseTime(event.start_time)}` <= current && !hasEnded(event, now);
}

/** Parses 'YYYY-MM-DD' as a calendar date (UTC midnight) so formatting never shifts the day. */
function asCalendarDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Adds whole days to an ISO date string. */
export function addDays(isoDate, days) {
  const date = asCalendarDate(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

const fmt = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
const longFmt = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const longYearFmt = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortFmt = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const dayNumFmt = fmt({ day: 'numeric' });
const monthFmt = fmt({ month: 'short' });
const weekdayFmt = fmt({ weekday: 'short' });

/** "Monday 7 December" (adds the year when it differs from the campus year). */
export function formatLongDate(isoDate, today = campusNow().date) {
  const sameYear = isoDate.slice(0, 4) === today.slice(0, 4);
  return (sameYear ? longFmt : longYearFmt).format(asCalendarDate(isoDate)).replace(',', '');
}

/** "Mon 7 Dec" */
export const formatShortDate = (isoDate) => shortFmt.format(asCalendarDate(isoDate)).replace(',', '');

/** Pieces for a compact date block: { day: '7', month: 'Dec', weekday: 'Mon' } */
export function dateParts(isoDate) {
  const date = asCalendarDate(isoDate);
  return { day: dayNumFmt.format(date), month: monthFmt.format(date), weekday: weekdayFmt.format(date) };
}

/** Friendly heading for a feed day: Today / Tomorrow / Monday 7 December. */
export function relativeDayLabel(isoDate, today = campusNow().date) {
  if (isoDate === today) return 'Today';
  if (isoDate === addDays(today, 1)) return 'Tomorrow';
  return formatLongDate(isoDate, today);
}

/** "14:00 – 16:00" */
export const timeRange = (event) => `${shortTime(event.start_time)} – ${shortTime(event.end_time)}`;
