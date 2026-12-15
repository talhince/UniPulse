"""EventController (D3): event listing/filtering and organizer CRUD."""

import datetime as dt
from typing import Annotated

from fastapi import APIRouter, Body, Query, Response
from pydantic import BeforeValidator
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.clock import now_local
from app.dependencies import CurrentManager, CurrentOrganizer, DbSession
from app.errors import api_error
from app.models import (
    Admin,
    CalendarEntry,
    CancellationNotice,
    ClubOrganizer,
    Event,
    EventCategory,
    EventImage,
    Registration,
    User,
)
from app.schemas import EventOut, EventWrite, ParticipantOut
from app.services.google_calendar_service import GoogleCalendarService
from app.services.registration_service import has_ended


MAX_IMAGE_BYTES = 2 * 1024 * 1024


def _image_type(data: bytes) -> str | None:
    """Trust the file's signature, never the client's Content-Type (no SVG, no HTML)."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


class EventController:
    def __init__(self, db: Session):
        self.db = db

    def list_events(
        self, date: dt.date | None, category: EventCategory | None, club_id: int | None
    ) -> list[Event]:
        query = select(Event).options(joinedload(Event.club))
        if date is not None:
            query = query.where(Event.date == date)
        if category is not None:
            query = query.where(Event.category == category)
        if club_id is not None:
            query = query.where(Event.club_id == club_id)
        query = query.order_by(Event.date, Event.start_time, Event.event_id)
        return list(self.db.scalars(query))

    def get_event(self, event_id: int) -> Event:
        event = self.db.get(Event, event_id, options=[joinedload(Event.club)])
        if event is None:
            raise self._not_found()
        return event

    def create_event(self, data: EventWrite, organizer: ClubOrganizer) -> Event:
        club_id = data.club_id or organizer.club_id
        club = next((c for c in organizer.clubs if c.club_id == club_id), None)
        if club is None:
            raise api_error(403, "NOT_CLUB_ORGANIZER", "Bu kulübün organizatörü değilsiniz.")
        event = Event(
            **data.model_dump(exclude={"club_id"}),
            club=club,
            creator=organizer,
            participant_count=0,
        )
        self.db.add(event)
        self.db.commit()
        return event

    def participants(self, event_id: int, manager: User) -> list[ParticipantOut]:
        self._check_owner(self.get_event(event_id), manager)
        rows = self.db.execute(
            select(User.user_id, User.full_name, User.email, Registration.registered_at)
            .join(Registration, Registration.student_id == User.user_id)
            .where(Registration.event_id == event_id)
            .order_by(Registration.registered_at, Registration.registration_id)
        )
        return [ParticipantOut(**row._mapping) for row in rows]

    def update_event(self, event_id: int, data: EventWrite, organizer: User) -> Event:
        # The row lock keeps participant_count stable against concurrent "attend" requests.
        event = self._lock_owned_event(event_id, organizer)
        if event.is_cancelled and not isinstance(organizer, Admin):
            raise api_error(400, "EVENT_CANCELLED", "İptal edilmiş bir etkinlik düzenlenemez.")
        if data.capacity < event.participant_count:
            raise api_error(
                400,
                "CAPACITY_BELOW_PARTICIPANTS",
                f"Kapasite mevcut katılımcı sayısından ({event.participant_count}) az olamaz.",
            )
        for field, value in data.model_dump(exclude={"club_id"}).items():
            setattr(event, field, value)
        self.db.commit()
        return event

    def delete_event(self, event_id: int, organizer: User) -> None:
        event = self._lock_owned_event(event_id, organizer)
        google_event_ids = list(
            self.db.scalars(
                select(CalendarEntry.google_event_id).where(
                    CalendarEntry.event_id == event_id,
                    CalendarEntry.google_event_id.is_not(None),
                )
            )
        )
        if not has_ended(event, now_local()):
            registered = self.db.scalars(
                select(Registration.student_id).where(Registration.event_id == event_id)
            )
            self.db.add_all(
                CancellationNotice(student_id=student_id, title=event.title, date=event.date)
                for student_id in registered
            )
        self.db.delete(event)  # Registration and CalendarEntry rows cascade in the DB
        self.db.commit()
        GoogleCalendarService().remove_events(google_event_ids)

    def get_image(self, event_id: int) -> tuple[bytes, str]:
        row = self.db.execute(
            select(EventImage.data, EventImage.content_type).where(EventImage.event_id == event_id)
        ).first()
        if row is None:
            raise api_error(404, "IMAGE_NOT_FOUND", "Bu etkinliğin afişi yok.")
        return row.data, row.content_type

    def set_image(self, event_id: int, data: bytes, organizer: User) -> Event:
        if len(data) > MAX_IMAGE_BYTES:
            raise api_error(413, "IMAGE_TOO_LARGE", "Afiş en fazla 2 MB olabilir.")
        content_type = _image_type(data)
        if content_type is None:
            raise api_error(400, "INVALID_IMAGE", "Afiş JPEG, PNG veya WEBP olmalıdır.")
        event = self._lock_owned_event(event_id, organizer)
        if event.image is None:
            event.image = EventImage()
        event.image.content_type = content_type
        event.image.data = data
        event.image.updated_at = dt.datetime.now(dt.timezone.utc)
        self.db.commit()
        return event

    def remove_image(self, event_id: int, organizer: User) -> Event:
        event = self._lock_owned_event(event_id, organizer)
        event.image = None  # delete-orphan removes the row
        self.db.commit()
        return event

    def _lock_owned_event(self, event_id: int, organizer: User) -> Event:
        """SELECT ... FOR UPDATE, then allow only the club's organizers (or an admin)."""
        event = self.db.scalar(select(Event).where(Event.event_id == event_id).with_for_update())
        if event is None:
            raise self._not_found()
        self._check_owner(event, organizer)
        return event

    @staticmethod
    def _check_owner(event: Event, manager: User) -> None:
        if not isinstance(manager, Admin) and event.club_id not in manager.club_ids:
            raise api_error(
                403, "NOT_CLUB_ORGANIZER", "Yalnızca kendi kulübünüzün etkinliklerini yönetebilirsiniz."
            )

    @staticmethod
    def _not_found():
        return api_error(404, "EVENT_NOT_FOUND", "Etkinlik bulunamadı.")


# --------------------------------------------------------------------------- routes

router = APIRouter(prefix="/events", tags=["Events"])

# Clients may send unused filters as empty strings (?date=&category=&club_id=).
_blank_to_none = BeforeValidator(lambda value: None if value == "" else value)


@router.get("", response_model=list[EventOut], summary="Etkinlik listeleme / filtreleme")
def list_events(
    db: DbSession,
    date: Annotated[dt.date | None, _blank_to_none, Query(description="YYYY-MM-DD")] = None,
    category: Annotated[EventCategory | None, _blank_to_none, Query()] = None,
    club_id: Annotated[int | None, _blank_to_none, Query()] = None,
):
    return EventController(db).list_events(date, category, club_id)


@router.get("/{event_id}", response_model=EventOut, summary="Etkinlik detayı")
def get_event(event_id: int, db: DbSession):
    return EventController(db).get_event(event_id)


@router.post("", response_model=EventOut, status_code=201, summary="Etkinlik oluştur (Organizer)")
def create_event(data: EventWrite, organizer: CurrentOrganizer, db: DbSession):
    return EventController(db).create_event(data, organizer)


@router.put("/{event_id}", response_model=EventOut, summary="Etkinlik düzenle (kulübün organizatörü)")
def update_event(event_id: int, data: EventWrite, organizer: CurrentManager, db: DbSession):
    return EventController(db).update_event(event_id, data, organizer)


@router.delete("/{event_id}", status_code=204, summary="Etkinlik sil (kulübün organizatörü)")
def delete_event(event_id: int, organizer: CurrentManager, db: DbSession):
    EventController(db).delete_event(event_id, organizer)
    return Response(status_code=204)


@router.get("/{event_id}/image", summary="Etkinlik afişi")
def get_image(event_id: int, db: DbSession):
    data, content_type = EventController(db).get_image(event_id)
    return Response(
        data,
        media_type=content_type,
        # The URL carries a version, so a replaced poster gets a new address.
        headers={"Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"},
    )


@router.put("/{event_id}/image", response_model=EventOut, summary="Afiş yükle (kulübün organizatörü)")
def set_image(
    event_id: int,
    data: Annotated[bytes, Body(media_type="image/jpeg")],
    organizer: CurrentManager,
    db: DbSession,
):
    return EventController(db).set_image(event_id, data, organizer)


@router.delete("/{event_id}/image", response_model=EventOut, summary="Afişi kaldır (kulübün organizatörü)")
def remove_image(event_id: int, organizer: CurrentManager, db: DbSession):
    return EventController(db).remove_image(event_id, organizer)


@router.get(
    "/{event_id}/participants",
    response_model=list[ParticipantOut],
    summary="Kayıt yapanlar (kulübün organizatörü veya admin)",
)
def participants(event_id: int, manager: CurrentManager, db: DbSession):
    return EventController(db).participants(event_id, manager)
