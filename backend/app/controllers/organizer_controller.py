"""Notifications for organizers: events of their club that SKS has cancelled."""

from fastapi import APIRouter, Response
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.dependencies import CurrentOrganizer, DbSession
from app.errors import api_error
from app.models import CancellationRead, Event, EventCancellation
from app.schemas import ClubOut, OrganizerNotificationOut, PrivacyStatusOut
from app.services.student_access import accept_privacy_notice, consent_pending

router = APIRouter(prefix="/organizers/me", tags=["Organizer"])


@router.get("/clubs", response_model=list[ClubOut], summary="Kulüplerim (Organizer)")
def my_clubs(organizer: CurrentOrganizer):
    return organizer.clubs


@router.get("/privacy", response_model=PrivacyStatusOut, summary="KVKK onayı gerekiyor mu (Organizer)")
def privacy_status(organizer: CurrentOrganizer, db: DbSession):
    return PrivacyStatusOut(required=consent_pending(db, organizer.user_id))


@router.post("/privacy/accept", status_code=204, summary="KVKK metnini onayla (Organizer)")
def accept_privacy(organizer: CurrentOrganizer, db: DbSession):
    accept_privacy_notice(db, organizer.user_id)
    db.commit()
    return Response(status_code=204)


@router.get("/notifications", response_model=list[OrganizerNotificationOut], summary="İptal bildirimleri (Organizer)")
def list_notifications(organizer: CurrentOrganizer, db: DbSession):
    mine = (CancellationRead.event_id == Event.event_id) & (
        CancellationRead.organizer_id == organizer.user_id
    )
    rows = db.execute(
        select(Event.event_id, Event.title, Event.date, EventCancellation, CancellationRead.organizer_id)
        .join(EventCancellation, EventCancellation.event_id == Event.event_id)
        .outerjoin(CancellationRead, mine)
        .where(Event.club_id.in_(organizer.club_ids))
        .order_by(EventCancellation.cancelled_at.desc())
    )
    return [
        OrganizerNotificationOut(
            event_id=event_id,
            title=title,
            date=date,
            reason=cancellation.reason,
            cancelled_at=cancellation.cancelled_at,
            seen=read_by is not None,
        )
        for event_id, title, date, cancellation, read_by in rows
    ]


@router.post("/notifications/{event_id}/seen", status_code=204, summary="Bildirimi okundu işaretle (Organizer)")
def mark_seen(event_id: int, organizer: CurrentOrganizer, db: DbSession):
    owned = db.scalar(
        select(EventCancellation.event_id)
        .join(Event, Event.event_id == EventCancellation.event_id)
        .where(Event.event_id == event_id, Event.club_id.in_(organizer.club_ids))
    )
    if owned is None:
        raise api_error(404, "NOTICE_NOT_FOUND", "Bildirim bulunamadı.")
    db.execute(
        insert(CancellationRead)
        .values(event_id=event_id, organizer_id=organizer.user_id)
        .on_conflict_do_nothing()
    )
    db.commit()
    return Response(status_code=204)
