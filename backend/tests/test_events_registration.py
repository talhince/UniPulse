from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import func, select

from app.models import CalendarEntry, Event, EventImage, Registration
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


def test_cancel_frees_the_spot(client, organizer, make_event, make_student):
    event = make_event(capacity=1)
    first, second = make_student(), make_student()
    url = f"/api/events/{event.event_id}/attend"

    assert client.delete(url, headers=auth(first)).json()["detail"]["code"] == "NOT_REGISTERED"
    client.post(url, headers=auth(first))
    assert client.delete(url, headers=auth(organizer)).status_code == 403
    assert client.delete(url, headers=auth(first)).json() == {"participant_count": 0}
    assert client.post(url, headers=auth(second)).status_code == 201


def test_cannot_cancel_after_the_event(client, db, make_event, make_student):
    event, student = make_event(days=-2), make_student()
    db.add(Registration(student_id=student.user_id, event_id=event.event_id))
    db.commit()
    response = client.delete(f"/api/events/{event.event_id}/attend", headers=auth(student))
    assert response.json()["detail"]["code"] == "EVENT_ENDED"


def test_deleting_an_event_notifies_registered_students(client, organizer, make_event, make_student):
    event, student, other = make_event(title="Gone"), make_student(), make_student()
    client.post(f"/api/events/{event.event_id}/attend", headers=auth(student))
    client.delete(f"/api/events/{event.event_id}", headers=auth(organizer))

    cancelled = client.get("/api/students/me/events", headers=auth(student)).json()["cancelled"]
    assert [n["title"] for n in cancelled] == ["Gone"]
    assert client.get("/api/students/me/events", headers=auth(other)).json()["cancelled"] == []

    url = f"/api/students/me/notices/{cancelled[0]['notice_id']}"
    assert client.delete(url, headers=auth(other)).status_code == 404
    assert client.delete(url, headers=auth(student)).status_code == 204
    assert client.get("/api/students/me/events", headers=auth(student)).json()["cancelled"] == []


def test_event_poster(client, db, organizer, make_event, make_student):
    event = make_event()
    url = f"/api/events/{event.event_id}/image"
    jpeg = b"\xff\xd8\xff" + b"0" * 100
    send = {**auth(organizer), "Content-Type": "image/jpeg"}

    assert client.get(url).json()["detail"]["code"] == "IMAGE_NOT_FOUND"
    assert client.get(f"/api/events/{event.event_id}").json()["image_url"] is None
    assert client.put(url, content=jpeg, headers={"Content-Type": "image/jpeg"}).status_code == 401
    student = {**auth(make_student()), "Content-Type": "image/jpeg"}
    assert client.put(url, content=jpeg, headers=student).status_code == 403
    assert client.put(url, content=b"<svg/>", headers=send).json()["detail"]["code"] == "INVALID_IMAGE"
    too_big = client.put(url, content=jpeg + b"0" * (2 * 1024 * 1024), headers=send)
    assert (too_big.status_code, too_big.json()["detail"]["code"]) == (413, "IMAGE_TOO_LARGE")

    first = client.put(url, content=jpeg, headers=send).json()["image_url"]
    served = client.get(f"/api{first}")
    assert served.content == jpeg and served.headers["content-type"] == "image/jpeg"
    assert client.get("/api/events").json()[0]["image_url"] == first

    png = b"\x89PNG\r\n\x1a\n" + b"1" * 50
    second = client.put(url, content=png, headers=send).json()["image_url"]
    assert second != first and client.get(url).headers["content-type"] == "image/png"

    assert client.delete(url, headers=auth(organizer)).json()["image_url"] is None
    assert client.get(url).status_code == 404

    client.put(url, content=jpeg, headers=send)
    assert client.delete(f"/api/events/{event.event_id}", headers=auth(organizer)).status_code == 204
    assert count(db, EventImage, event_id=event.event_id) == 0
