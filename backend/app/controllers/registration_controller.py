"""Student routes: attend, add to calendar, my events."""

from fastapi import APIRouter, Response

from app.dependencies import CurrentStudent, DbSession
from app.schemas import AttendResponse, CalendarEntryOut, MyEventsResponse
from app.services.google_calendar_service import GoogleCalendarService
from app.services.registration_service import RegistrationService

router = APIRouter(tags=["Registrations"])


@router.post(
    "/events/{event_id}/attend",
    response_model=AttendResponse,
    status_code=201,
    summary="Etkinliğe katıl (Student)",
)
def attend(event_id: int, student: CurrentStudent, db: DbSession):
    return RegistrationService(db).attend(event_id, student)


@router.post(
    "/events/{event_id}/calendar",
    response_model=CalendarEntryOut,
    status_code=201,
    summary="Google Calendar'a ekle (Student)",
    responses={200: {"model": CalendarEntryOut, "description": "Zaten eklenmiş"}},
)
def add_to_calendar(event_id: int, student: CurrentStudent, db: DbSession, response: Response):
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
