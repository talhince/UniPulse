/**
 * EventFilter (D3 class diagram 2): optional date, category and club;
 * `apply(events)` returns the matching events. Filtering runs on the client
 * (SRS FR-3) so changing a filter is instant and costs no extra mobile data.
 * The semantics match the backend query parameters of GET /events.
 */
import { hasEnded, campusNow } from './time.js';

export class EventFilter {
  /**
   * @param {{ date?: string|null, category?: string|null, clubId?: number|null, clubIds?: Set<number>|null }} [criteria]
   */
  constructor({ date = null, category = null, clubId = null, clubIds = null, query = '', until = null } = {}) {
    this.query = query.trim().toLocaleLowerCase('tr-TR');
    this.until = until; // last date included, for "This week"

    this.date = date || null; // 'YYYY-MM-DD'
    this.category = category || null; // one of CATEGORIES
    this.clubId = clubId ? Number(clubId) : null;
    this.clubIds = clubIds instanceof Set ? clubIds : null; // for "Followed clubs"
  }

  get isActive() {
    return Boolean(this.date || this.category || this.clubId || this.clubIds !== null || this.query || this.until);
  }

  /** @param {Array<object>} events */
  apply(events) {
    return events.filter(
      (event) =>
        (!this.date || event.date === this.date) &&
        (!this.category || event.category === this.category) &&
        (!this.clubId || event.club_id === this.clubId) &&
        (this.clubIds === null || this.clubIds.has(event.club_id)) &&
        (!this.until || event.date <= this.until) &&
        (!this.query ||
          [event.title, event.description, event.club_name, event.location].some((text) =>
            text?.toLocaleLowerCase('tr-TR').includes(this.query),
          )),
    );
  }
}

/** The main feed shows upcoming events only (SRS US-01), soonest first; cancelled ones are left out. */
export function upcomingOnly(events, now = campusNow()) {
  return events.filter((event) => !event.is_cancelled && !hasEnded(event, now));
}

/** Groups an already-sorted list by date: [{ date, events: [...] }]. */
export function groupByDate(events) {
  const groups = [];
  for (const event of events) {
    const last = groups[groups.length - 1];
    if (last && last.date === event.date) last.events.push(event);
    else groups.push({ date: event.date, events: [event] });
  }
  return groups;
}
