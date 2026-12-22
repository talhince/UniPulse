"""Student routes: attend, add to calendar, my events."""

from fastapi import APIRouter, Response

from app.controllers.club_controller import student_club_engagement
from app.dependencies import ConsentingStudent, CurrentStudent, DbSession
from app.schemas import AttendResponse, CalendarEntryOut, CancelResponse, MyClubsEngagementOut, MyEventsResponse
from app.services.google_calendar_service import GoogleCalendarService
from app.services.registration_service import RegistrationService

router = APIRouter(tags=["Registrations"])


@router.post(
    "/events/{event_id}/attend",
    response_model=AttendResponse,
    status_code=201,
    summary="Etkinliğe katıl (Student)",
)
def attend(event_id: int, student: ConsentingStudent, db: DbSession):
    return RegistrationService(db).attend(event_id, student)


@router.delete(
    "/events/{event_id}/attend",
    response_model=CancelResponse,
    summary="Kaydı iptal et (Student)",
)
def cancel(event_id: int, student: CurrentStudent, db: DbSession):
    return RegistrationService(db).cancel(event_id, student)


@router.delete("/students/me/notices/{notice_id}", status_code=204, summary="Bildirimi kapat (Student)")
def dismiss_notice(notice_id: int, student: CurrentStudent, db: DbSession):
    RegistrationService(db).dismiss_notice(notice_id, student)
    return Response(status_code=204)


@router.post(
    "/events/{event_id}/calendar",
    response_model=CalendarEntryOut,
    status_code=201,
    summary="Google Calendar'a ekle (Student)",
    responses={200: {"model": CalendarEntryOut, "description": "Zaten eklenmiş"}},
)
def add_to_calendar(event_id: int, student: ConsentingStudent, db: DbSession, response: Response):
    entry, created = GoogleCalendarService().add_entry(db, event_id, student)
    if not created:
        response.status_code = 200
    return entry


@router.get(
    "/students/me/events",
    response_model=MyEventsResponse,
    summary="Kayıtlı etkinliklerim (Student)",
)
def my_events(student: CurrentStudent, db: DbSession):
    return RegistrationService(db).my_events(student)


@router.get(
    "/students/me/clubs",
    response_model=MyClubsEngagementOut,
    summary="Takip edilen kulüpler ve verilen oylar (Student)",
)
def my_clubs_engagement(student: CurrentStudent, db: DbSession):
    return student_club_engagement(db, student.user_id)
