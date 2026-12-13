"""Who may attend events: students, and organizers who are also students.

Such an organizer gets a row in the `students` table next to their organizer row, which is
what registrations and calendar entries already reference. SKS decides this when it creates
the account.
"""

from sqlalchemy import insert, select, update
from sqlalchemy.orm import Session

from app.models import Event, Registration, Student

_students = Student.__table__


def is_student(db: Session, user_id: int) -> bool:
    return db.scalar(select(_students.c.user_id).where(_students.c.user_id == user_id)) is not None


def grant_student_access(db: Session, user_id: int) -> None:
    db.execute(insert(_students).values(user_id=user_id, kvkk_accepted=False))


def consent_pending(db: Session, user_id: int) -> bool:
    """True until an organizer-student accepts the privacy notice (students do so when registering)."""
    accepted = db.scalar(select(_students.c.kvkk_accepted).where(_students.c.user_id == user_id))
    return accepted is False


def accept_privacy_notice(db: Session, user_id: int) -> None:
    db.execute(update(_students).where(_students.c.user_id == user_id).values(kvkk_accepted=True))


def release_spots(db: Session, user_id: int) -> None:
    """Free the places a person holds, before their account is removed."""
    registered = select(Registration.event_id).where(Registration.student_id == user_id)
    events = db.scalars(
        select(Event)
        .where(Event.event_id.in_(registered))
        .order_by(Event.event_id)  # one lock order, so two removals cannot deadlock
        .with_for_update()
    ).all()
    for event in events:
        event.participant_count -= 1
