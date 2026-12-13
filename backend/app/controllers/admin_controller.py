"""AdminController: the university's SKS office oversees events, organizers and students.

Every route needs an ADMIN token. Admin accounts are only made with create_admin.py.
Editing and deleting events and reading participant lists use the EventController routes.
"""

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.clock import now_local
from app.dependencies import CurrentAdmin, DbSession, get_current_admin
from app.errors import api_error
from app.models import Club, ClubOrganizer, Event, EventCancellation, Registration, Student, User
from app.schemas import (
    AdminEventOut,
    CancelEventRequest,
    EventOut,
    OrganizerAccountOut,
    OrganizerCreate,
    PasswordReset,
    StudentAccountOut,
)
from app.security import hash_password
from app.services.registration_service import has_ended


class AdminController:
    def __init__(self, db: Session):
        self.db = db

    # ----------------------------------------------------------------- events

    def list_events(self) -> list[AdminEventOut]:
        events = self.db.scalars(
            select(Event)
            .options(joinedload(Event.club))
            .order_by(Event.date, Event.start_time, Event.event_id)
        )
        return [self._event_out(event) for event in events]

    def cancel_event(self, event_id: int, reason: str, admin: User) -> AdminEventOut:
        # Same row lock as attend, so nobody can register while the event is being cancelled.
        event = self._lock_event(event_id)
        if event.cancellation is not None:
            raise api_error(409, "ALREADY_CANCELLED", "Etkinlik zaten iptal edilmiş.")
        if has_ended(event, now_local()):
            raise api_error(400, "EVENT_ENDED", "Sona ermiş bir etkinlik iptal edilemez.")
        event.cancellation = EventCancellation(reason=reason, cancelled_by=admin.user_id)
        self.db.commit()
        self.db.refresh(event.cancellation)
        return self._event_out(event)

    def restore_event(self, event_id: int) -> AdminEventOut:
        event = self._lock_event(event_id)
        event.cancellation = None  # delete-orphan removes it, and its "read" marks cascade
        self.db.commit()
        return self._event_out(event)

    def _lock_event(self, event_id: int) -> Event:
        event = self.db.scalar(select(Event).where(Event.event_id == event_id).with_for_update())
        if event is None:
            raise api_error(404, "EVENT_NOT_FOUND", "Etkinlik bulunamadı.")
        return event

    @staticmethod
    def _event_out(event: Event) -> AdminEventOut:
        cancellation = event.cancellation
        return AdminEventOut(
            **EventOut.model_validate(event).model_dump(),
            cancellation_reason=cancellation.reason if cancellation else None,
            cancelled_at=cancellation.cancelled_at if cancellation else None,
        )

    # ------------------------------------------------------------- organizers

    def list_organizers(self) -> list[OrganizerAccountOut]:
        organizers = self.db.scalars(
            select(ClubOrganizer)
            .options(joinedload(ClubOrganizer.club))
            .order_by(ClubOrganizer.full_name)
        )
        return [self._organizer_out(o) for o in organizers]

    def create_organizer(self, data: OrganizerCreate) -> OrganizerAccountOut:
        email = data.email.lower()
        if self.db.scalar(select(User.user_id).where(User.email == email)) is not None:
            raise self._email_taken()
        club = self.db.scalar(select(Club).where(Club.name == data.club_name))
        organizer = ClubOrganizer(
            full_name=data.full_name,
            email=email,
            password_hash=hash_password(data.password),
            club=club or Club(name=data.club_name),
        )
        self.db.add(organizer)
        try:
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            raise self._email_taken()
        return self._organizer_out(organizer)

    def reset_password(self, user_id: int, password: str) -> None:
        self._organizer(user_id).password_hash = hash_password(password)
        self.db.commit()

    def delete_organizer(self, user_id: int) -> None:
        # The club and its events stay; events just lose their "created by".
        self.db.delete(self._organizer(user_id))
        self.db.commit()

    def _organizer(self, user_id: int) -> ClubOrganizer:
        organizer = self.db.get(ClubOrganizer, user_id)
        if organizer is None:
            raise api_error(404, "USER_NOT_FOUND", "Kullanıcı bulunamadı.")
        return organizer

    @staticmethod
    def _organizer_out(o: ClubOrganizer) -> OrganizerAccountOut:
        return OrganizerAccountOut(
            user_id=o.user_id,
            full_name=o.full_name,
            email=o.email,
            club_id=o.club_id,
            club_name=o.club.name,
        )

    @staticmethod
    def _email_taken():
        return api_error(409, "EMAIL_TAKEN", "Bu e-posta adresi zaten kayıtlı.")

    # --------------------------------------------------------------- students

    def list_students(self) -> list[StudentAccountOut]:
        rows = self.db.execute(
            select(
                Student.user_id,
                Student.full_name,
                Student.email,
                func.count(Registration.registration_id),
            )
            .outerjoin(Registration, Registration.student_id == Student.user_id)
            .group_by(Student.user_id, User.user_id)
            .order_by(Student.full_name)
        )
        return [
            StudentAccountOut(user_id=uid, full_name=name, email=email, registration_count=count)
            for uid, name, email, count in rows
        ]

    def delete_student(self, user_id: int) -> None:
        student = self.db.get(Student, user_id)
        if student is None:
            raise api_error(404, "USER_NOT_FOUND", "Kullanıcı bulunamadı.")
        # Give their spots back; lock in id order so two deletions cannot deadlock.
        registered = select(Registration.event_id).where(Registration.student_id == user_id)
        events = self.db.scalars(
            select(Event)
            .where(Event.event_id.in_(registered))
            .order_by(Event.event_id)
            .with_for_update()
        ).all()
        for event in events:
            event.participant_count -= 1
        self.db.delete(student)
        self.db.commit()


# --------------------------------------------------------------------------- routes

router = APIRouter(prefix="/admin", tags=["Admin"], dependencies=[Depends(get_current_admin)])


@router.get("/events", response_model=list[AdminEventOut], summary="Tüm etkinlikler (iptal sebebiyle)")
def list_events(db: DbSession):
    return AdminController(db).list_events()


@router.post("/events/{event_id}/cancel", response_model=AdminEventOut, summary="Etkinliği gerekçeyle iptal et")
def cancel_event(event_id: int, data: CancelEventRequest, admin: CurrentAdmin, db: DbSession):
    return AdminController(db).cancel_event(event_id, data.reason, admin)


@router.delete("/events/{event_id}/cancel", response_model=AdminEventOut, summary="İptali geri al")
def restore_event(event_id: int, db: DbSession):
    return AdminController(db).restore_event(event_id)


@router.get("/organizers", response_model=list[OrganizerAccountOut], summary="Organizatör hesapları")
def list_organizers(db: DbSession):
    return AdminController(db).list_organizers()


@router.post("/organizers", response_model=OrganizerAccountOut, status_code=201, summary="Organizatör oluştur")
def create_organizer(data: OrganizerCreate, db: DbSession):
    return AdminController(db).create_organizer(data)


@router.put("/organizers/{user_id}/password", status_code=204, summary="Organizatör şifresini sıfırla")
def reset_password(user_id: int, data: PasswordReset, db: DbSession):
    AdminController(db).reset_password(user_id, data.password)
    return Response(status_code=204)


@router.delete("/organizers/{user_id}", status_code=204, summary="Organizatör hesabını sil")
def delete_organizer(user_id: int, db: DbSession):
    AdminController(db).delete_organizer(user_id)
    return Response(status_code=204)


@router.get("/students", response_model=list[StudentAccountOut], summary="Öğrenci hesapları")
def list_students(db: DbSession):
    return AdminController(db).list_students()


@router.delete("/students/{user_id}", status_code=204, summary="Öğrenci hesabını sil")
def delete_student(user_id: int, db: DbSession):
    AdminController(db).delete_student(user_id)
    return Response(status_code=204)
