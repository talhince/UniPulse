export const CATEGORIES = {
  TECHNOLOGY: 'Teknoloji',
  MUSIC: 'Müzik',
  SPORTS: 'Spor',
  CAREER: 'Kariyer',
  ARTS: 'Sanat',
  ACADEMIC: 'Akademik',
}

// Same timezone the backend uses to decide what is "today" and what has ended.
const TIMEZONE = 'Europe/Istanbul'

const dateFormat = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  weekday: 'long',
  timeZone: 'UTC',
})

// "YYYY-MM-DD" is a calendar date; format it in UTC so it never shifts by a day.
export const formatDate = (value) => dateFormat.format(new Date(`${value}T00:00:00Z`))

export const formatTime = (value) => value.slice(0, 5)

/** Current campus time as "YYYY-MM-DDTHH:MM:SS", comparable as a string. */
export function campusNow() {
  return new Date().toLocaleString('sv-SE', { timeZone: TIMEZONE }).replace(' ', 'T')
}

export const campusToday = () => campusNow().slice(0, 10)

export const hasEnded = (event) => `${event.date}T${event.end_time}` <= campusNow()

/** Pre-filled "new event" page on the user's own Google Calendar. */
export function googleCalendarUrl(event) {
  const stamp = (time) => `${event.date}T${time}`.replace(/[-:]/g, '').slice(0, 15)
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(event.start_time)}/${stamp(event.end_time)}`,
    ctz: TIMEZONE,
    location: event.location,
    details: event.description ?? '',
  })
  return `https://calendar.google.com/calendar/render?${params}`
}
