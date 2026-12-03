"""RegistrationService (D3): attending events and a student's own event list."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.clock import now_local
from app.errors import api_error
from app.models import Event, Registration, Student
from app.schemas import AttendResponse, MyEventsResponse


def has_ended(event: Event, now: datetime) -> bool:
    return datetime.combine(event.date, event.end_time) <= now


class RegistrationService:
    def __init__(self, db: Session):
        self.db = db

    def attend(self, event_id: int, student: Student) -> AttendResponse:
        """Atomic capacity check.

        The session has already issued BEGIN (SQLAlchemy autobegin). SELECT ... FOR UPDATE
        locks the event row until commit/rollback, so concurrent requests for the same event
        run the checks below one at a time and each sees the previous one's result.
        """
        event = self.db.scalar(select(Event).where(Event.event_id == event_id).with_for_update())
        if event is None:
            raise api_error(404, "EVENT_NOT_FOUND", "Etkinlik bulunamadı.")

        already = self.db.scalar(
            select(Registration.registration_id).where(
                Registration.student_id == student.user_id, Registration.event_id == event_id
            )
        )
        if already is not None:
            raise api_error(409, "ALREADY_REGISTERED", "Bu etkinliğe zaten kayıtlısınız.")
        if has_ended(event, now_local()):
            raise api_error(400, "EVENT_ENDED", "Sona ermiş bir etkinliğe kayıt olunamaz.")
        if event.is_full:
            raise api_error(400, "EVENT_FULL", "Etkinlik kontenjanı dolu.")

        registration = Registration(student_id=student.user_id, event_id=event_id)
        self.db.add(registration)
        event.participant_count += 1
        self.db.commit()
        return AttendResponse(
            registration_id=registration.registration_id,
            participant_count=event.participant_count,
        )

    def my_events(self, student: Student) -> MyEventsResponse:
        events = self.db.scalars(
            select(Event)
            .join(Registration, Registration.event_id == Event.event_id)
            .where(Registration.student_id == student.user_id)
            .options(joinedload(Event.club))
            .order_by(Event.date, Event.start_time, Event.event_id)
        ).all()
        now = now_local()
        return MyEventsResponse(
            upcoming=[e for e in events if not has_ended(e, now)],  # soonest first
            past=[e for e in reversed(events) if has_ended(e, now)],  # most recent first
        )
