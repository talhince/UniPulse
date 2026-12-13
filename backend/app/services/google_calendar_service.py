"""GoogleCalendarService (D3).

SIMULATED: no Google API calls are made, because the project has no Google OAuth
credentials or per-student consent flow yet. `_insert_remote` and `remove_events`
are the only two places that must change to talk to the real Calendar API.
"""

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import api_error
from app.models import CalendarEntry, Event, Student

logger = logging.getLogger("uvicorn.error")


class GoogleCalendarService:
    def add_entry(self, db: Session, event_id: int, student: Student) -> tuple[CalendarEntry, bool]:
        """Return (entry, created). Repeating the call returns the existing entry."""
        # Row lock: serialises double clicks and blocks a concurrent event delete.
        event = db.scalar(select(Event).where(Event.event_id == event_id).with_for_update())
        if event is None:
            raise api_error(404, "EVENT_NOT_FOUND", "Etkinlik bulunamadı.")

        if event.is_cancelled:
            raise api_error(400, "EVENT_CANCELLED", "Bu etkinlik iptal edildi.")

        entry = db.scalar(
            select(CalendarEntry).where(
                CalendarEntry.student_id == student.user_id, CalendarEntry.event_id == event_id
            )
        )
        if entry is not None:
            return entry, False

        entry = CalendarEntry(
            student_id=student.user_id,
            event_id=event_id,
            google_event_id=self._insert_remote(event),
        )
        db.add(entry)
        db.commit()
        return entry, True

    def remove_events(self, google_event_ids: list[str]) -> None:
        """Called after an Event (and, by cascade, its CalendarEntry rows) is deleted."""
        for google_event_id in google_event_ids:
            logger.info("Google Calendar (simulated): removed %s", google_event_id)

    def _insert_remote(self, event: Event) -> str:
        # 32 hex chars is a valid Google event id (base32hex alphabet, 5-1024 chars).
        google_event_id = uuid.uuid4().hex
        logger.info(
            "Google Calendar (simulated): added %s for event %s", google_event_id, event.event_id
        )
        return google_event_id
