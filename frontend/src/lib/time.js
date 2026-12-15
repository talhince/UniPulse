/**
 * Date/time helpers.
 *
 * The backend stores event dates and times as naive values in campus time
 * (APP_TIMEZONE = Europe/Istanbul) and decides "ended" with
 * `datetime.combine(date, end_time) <= now_local()`. These helpers mirror that
 * rule so the UI never disagrees with the server, whatever the visitor's own timezone.
 */
import { getLang, translate } from './i18n.js';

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

function makeFormatters(locale) {
  const fmt = (options) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
  return {
    long: fmt({ weekday: 'long', day: 'numeric', month: 'long' }),
    longYear: fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    short: fmt({ weekday: 'short', day: 'numeric', month: 'short' }),
    dayNum: fmt({ day: 'numeric' }),
    month: fmt({ month: 'short' }),
    weekday: fmt({ weekday: 'short' }),
  };
}

const FORMATTERS = {
  en: makeFormatters('en-GB'),
  tr: makeFormatters('tr-TR'),
};

const getFmt = (lang = getLang()) => FORMATTERS[lang] || FORMATTERS.en;

/** "Monday 7 December" / "7 Aralık Pazartesi" (adds the year when it differs from campus year). */
export function formatLongDate(isoDate, today = campusNow().date, lang = getLang()) {
  const sameYear = isoDate.slice(0, 4) === today.slice(0, 4);
  const f = getFmt(lang);
  return (sameYear ? f.long : f.longYear).format(asCalendarDate(isoDate)).replace(',', '');
}

/** "Mon 7 Dec" / "7 Ara Pzt" */
export const formatShortDate = (isoDate, lang = getLang()) =>
  getFmt(lang).short.format(asCalendarDate(isoDate)).replace(',', '');

/** Pieces for a compact date block: { day: '7', month: 'Dec', weekday: 'Mon' } */
export function dateParts(isoDate, lang = getLang()) {
  const date = asCalendarDate(isoDate);
  const f = getFmt(lang);
  return { day: f.dayNum.format(date), month: f.month.format(date), weekday: f.weekday.format(date) };
}

/** Friendly heading for a feed day: Today / Tomorrow (Bugün / Yarın) / full date. */
export function relativeDayLabel(isoDate, today = campusNow().date, lang = getLang()) {
  if (isoDate === today) return translate('common.today', null, lang);
  if (isoDate === addDays(today, 1)) return translate('common.tomorrow', null, lang);
  return formatLongDate(isoDate, today, lang);
}

/** "14:00 – 16:00" */
export const timeRange = (event) => `${shortTime(event.start_time)} – ${shortTime(event.end_time)}`;

/**
 * True when two distinct, active events take place on the same date and their
 * [start_time, end_time) intervals overlap (back-to-back events like 14:00–16:00
 * and 16:00–18:00 do not conflict).
 */
export function eventsOverlap(a, b) {
  if (!a || !b || a.event_id === b.event_id) return false;
  if (a.is_cancelled || b.is_cancelled) return false;
  if (a.date !== b.date) return false;
  const startA = normaliseTime(a.start_time);
  const endA = normaliseTime(a.end_time);
  const startB = normaliseTime(b.start_time);
  const endB = normaliseTime(b.end_time);
  return startA < endB && startB < endA;
}

/** Returns all active events in `list` whose time overlaps `target`. */
export function findConflicts(target, list = []) {
  if (!target || !Array.isArray(list)) return [];
  return list.filter((other) => eventsOverlap(target, other));
}
