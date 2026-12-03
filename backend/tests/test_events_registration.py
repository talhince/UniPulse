from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import func, select

from app.models import CalendarEntry, Event, Registration
from app.services.google_calendar_service import GoogleCalendarService

from .conftest import auth


def count(db, model, **filters):
    return db.scalar(select(func.count()).select_from(model).filter_by(**filters))


def test_clubs_and_club_id_in_event_responses(client, organizer, make_event):
    event = make_event()
    assert client.get("/api/clubs").json() == [{"club_id": organizer.club_id, "name": "Test Club"}]
    assert client.get("/api/events").json()[0]["club_id"] == organizer.club_id
    assert client.get(f"/api/events/{event.event_id}").json()["club_id"] == organizer.club_id


def test_attend_duplicate_and_full(client, make_event, make_student):
    event = make_event(capacity=1)
    first, second = make_student(), make_student()
    url = f"/api/events/{event.event_id}/attend"

    ok = client.post(url, headers=auth(first))
    assert ok.status_code == 201
    assert ok.json()["participant_count"] == 1 and ok.json()["registration_id"] > 0

    duplicate = client.post(url, headers=auth(first))
    assert (duplicate.status_code, duplicate.json()["detail"]["code"]) == (409, "ALREADY_REGISTERED")

    full = client.post(url, headers=auth(second))
    assert (full.status_code, full.json()["detail"]["code"]) == (400, "EVENT_FULL")
    assert client.get(f"/api/events/{event.event_id}").json()["is_full"] is True


def test_attend_rejections(client, organizer, make_event, make_student):
    past, student = make_event(days=-2), make_student()
    url = f"/api/events/{past.event_id}/attend"

    assert client.post(url).status_code == 401
    assert client.post(url, headers=auth(organizer)).status_code == 403
    assert client.post(url, headers=auth(student)).json()["detail"]["code"] == "EVENT_ENDED"
    assert client.post("/api/events/999999/attend", headers=auth(student)).status_code == 404


def test_concurrent_attend_never_exceeds_capacity(client, db, make_event, make_student):
    event = make_event(capacity=5)
    headers = [auth(make_student()) for _ in range(25)]
    url = f"/api/events/{event.event_id}/attend"

    with ThreadPoolExecutor(25) as pool:
        responses = list(pool.map(lambda h: client.post(url, headers=h), headers))

    assert sorted(r.status_code for r in responses) == [201] * 5 + [400] * 20
    assert {r.json()["detail"]["code"] for r in responses if r.status_code == 400} == {"EVENT_FULL"}
    assert sorted(r.json()["participant_count"] for r in responses if r.status_code == 201) == [1, 2, 3, 4, 5]
    db.expire_all()
    assert db.get(Event, event.event_id).participant_count == 5
    assert count(db, Registration, event_id=event.event_id) == 5


def test_concurrent_double_click_registers_once(client, db, make_event, make_student):
    event, headers = make_event(), auth(make_student())
    url = f"/api/events/{event.event_id}/attend"

    with ThreadPoolExecutor(10) as pool:
        codes = list(pool.map(lambda _: client.post(url, headers=headers).status_code, range(10)))

    assert sorted(codes) == [201] + [409] * 9
    assert count(db, Registration, event_id=event.event_id) == 1


def test_my_events_split_and_order(client, db, organizer, make_event, make_student):
    student = make_student()
    for days, title in [(9, "later"), (2, "soon"), (-10, "old"), (-1, "recent")]:
        event = make_event(days=days, title=title)
        db.add(Registration(student_id=student.user_id, event_id=event.event_id))
    db.commit()
    make_event(title="not registered")

    body = client.get("/api/students/me/events", headers=auth(student)).json()
    assert [e["title"] for e in body["upcoming"]] == ["soon", "later"]
    assert [e["title"] for e in body["past"]] == ["recent", "old"]
    assert body["upcoming"][0]["club_id"] == organizer.club_id
    assert client.get("/api/students/me/events", headers=auth(organizer)).status_code == 403


def test_calendar_add_and_cleanup_on_event_delete(
    client, db, organizer, make_event, make_student, monkeypatch
):
    event, student = make_event(), make_student()
    url = f"/api/events/{event.event_id}/calendar"
    removed: list[str] = []
    monkeypatch.setattr(GoogleCalendarService, "remove_events", lambda self, ids: removed.extend(ids))

    first = client.post(url, headers=auth(student))
    assert first.status_code == 201
    assert set(first.json()) == {"entry_id", "google_event_id"}
    again = client.post(url, headers=auth(student))
    assert (again.status_code, again.json()) == (200, first.json())

    client.post(f"/api/events/{event.event_id}/attend", headers=auth(student))
    assert client.delete(f"/api/events/{event.event_id}", headers=auth(organizer)).status_code == 204

    assert removed == [first.json()["google_event_id"]]
    assert count(db, CalendarEntry) == 0 and count(db, Registration) == 0
    assert client.post(url, headers=auth(student)).status_code == 404


def test_calendar_requires_student(client, organizer, make_event):
    url = f"/api/events/{make_event().event_id}/calendar"
    assert client.post(url).status_code == 401
    assert client.post(url, headers=auth(organizer)).status_code == 403
