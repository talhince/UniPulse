from sqlalchemy import select, text

from app.database import engine, init_db
from app.models import Admin, Event

from .conftest import auth


def make_admin(db):
    admin = Admin(full_name="SKS", email="sks@test.edu", password_hash="x")
    db.add(admin)
    db.commit()
    return admin


def code(response):
    return response.status_code, response.json()["detail"]["code"]


def test_admin_routes_are_closed_to_others(client, organizer, make_student):
    for headers in (auth(organizer), auth(make_student())):
        for path in ("/api/admin/events", "/api/admin/organizers", "/api/admin/students"):
            assert code(client.get(path, headers=headers)) == (403, "ADMIN_ONLY")
    assert client.get("/api/admin/events").status_code == 401


def test_participants_for_own_organizer_and_admin(client, db, organizer, make_event, make_student):
    event, student, admin = make_event(), make_student(), make_admin(db)
    url = f"/api/events/{event.event_id}/participants"
    client.post(f"/api/events/{event.event_id}/attend", headers=auth(student))
    for viewer in (organizer, admin):
        people = client.get(url, headers=auth(viewer)).json()
        assert [(p["full_name"], p["email"]) for p in people] == [(student.full_name, student.email)]
    assert code(client.get(url, headers=auth(student))) == (403, "ORGANIZER_ONLY")

    new = {"full_name": "Other", "email": "other@test.edu", "password": "Other12345", "club_name": "Other Club"}
    assert client.post("/api/admin/organizers", headers=auth(admin), json=new).status_code == 201
    login = client.post("/api/auth/login", json={"email": "other@test.edu", "password": "Other12345"}).json()
    other = {"Authorization": f"Bearer {login['access_token']}"}
    assert code(client.get(url, headers=other)) == (403, "NOT_CLUB_ORGANIZER")


def test_cancel_notifies_organizer_and_blocks_students(client, db, organizer, make_event, make_student):
    event, student, late = make_event(), make_student(), make_student()
    admin = auth(make_admin(db))
    base = f"/api/events/{event.event_id}"
    client.post(f"{base}/attend", headers=auth(student))

    cancel = f"/api/admin/events/{event.event_id}/cancel"
    assert client.post(cancel, headers=auth(organizer), json={"reason": "Because"}).status_code == 403
    assert client.post(cancel, headers=admin, json={"reason": "  "}).status_code == 422
    done = client.post(cancel, headers=admin, json={"reason": "Hall is closed for repairs"}).json()
    assert done["is_cancelled"] and done["cancellation_reason"] == "Hall is closed for repairs"
    again = client.post(cancel, headers=admin, json={"reason": "Again, sorry"})
    assert code(again) == (409, "ALREADY_CANCELLED")

    public = client.get(base).json()
    assert public["is_cancelled"] and "cancellation_reason" not in public  # the reason is not public
    assert code(client.post(f"{base}/attend", headers=auth(late))) == (400, "EVENT_CANCELLED")
    assert code(client.post(f"{base}/calendar", headers=auth(student))) == (400, "EVENT_CANCELLED")
    mine = client.get("/api/students/me/events", headers=auth(student)).json()
    assert mine["upcoming"][0]["is_cancelled"]
    body = {"title": "New", "category": "MUSIC", "date": str(event.date), "start_time": "10:00:00",
            "end_time": "12:00:00", "location": "A", "capacity": 5}
    assert code(client.put(base, headers=auth(organizer), json=body)) == (400, "EVENT_CANCELLED")
    assert client.put(base, headers=admin, json=body).status_code == 200

    inbox = "/api/organizers/me/notifications"
    notes = client.get(inbox, headers=auth(organizer)).json()
    assert [(n["event_id"], n["reason"], n["seen"]) for n in notes] == [
        (event.event_id, "Hall is closed for repairs", False)
    ]
    for _ in range(2):  # marking twice is harmless
        assert client.post(f"{inbox}/{event.event_id}/seen", headers=auth(organizer)).status_code == 204
    assert client.get(inbox, headers=auth(organizer)).json()[0]["seen"] is True

    assert client.delete(cancel, headers=admin).json()["is_cancelled"] is False
    assert client.get(inbox, headers=auth(organizer)).json() == []
    assert client.post(f"{base}/attend", headers=auth(late)).status_code == 201


def test_admin_cannot_cancel_a_finished_event(client, db, make_event):
    event = make_event(days=-2)
    response = client.post(f"/api/admin/events/{event.event_id}/cancel", headers=auth(make_admin(db)),
                           json={"reason": "Too late"})
    assert code(response) == (400, "EVENT_ENDED")


def test_admin_manages_accounts(client, db, organizer, make_event, make_student):
    event, student = make_event(), make_student()
    event_id, student_id, organizer_id = event.event_id, student.user_id, organizer.user_id
    admin = auth(make_admin(db))
    client.post(f"/api/events/{event_id}/attend", headers=auth(student))

    assert client.get("/api/admin/students", headers=admin).json()[0]["registration_count"] == 1
    assert client.delete(f"/api/admin/students/{student_id}", headers=admin).status_code == 204
    assert db.scalar(select(Event.participant_count).where(Event.event_id == event_id)) == 0

    taken = {"full_name": "X", "email": "org@test.edu", "password": "Abcdef123", "club_name": "Test Club"}
    assert code(client.post("/api/admin/organizers", headers=admin, json=taken)) == (409, "EMAIL_TAKEN")
    reset = f"/api/admin/organizers/{organizer_id}/password"
    assert client.put(reset, headers=admin, json={"password": "weak"}).status_code == 422
    assert client.put(reset, headers=admin, json={"password": "NewPass123"}).status_code == 204
    login = client.post("/api/auth/login", json={"email": "org@test.edu", "password": "NewPass123"})
    assert login.status_code == 200
    assert client.delete(f"/api/admin/organizers/{organizer_id}", headers=admin).status_code == 204
    assert client.get(f"/api/events/{event_id}").status_code == 200  # the event stays


def test_admin_role_is_added_to_an_existing_database(client):
    """A database created before ADMIN existed gets the value on start-up."""
    with engine.begin() as connection:
        connection.execute(text("ALTER TYPE user_role RENAME VALUE 'ADMIN' TO 'OLD_ADMIN'"))
    init_db()
    with engine.connect() as connection:
        values = connection.scalars(text("SELECT unnest(enum_range(NULL::user_role))::text")).all()
    assert "ADMIN" in values


def test_admin_manages_clubs_and_memberships(client, db, organizer, make_event):
    event = make_event()
    admin, org = auth(make_admin(db)), auth(organizer)
    club_id, organizer_id, event_id = organizer.club_id, organizer.user_id, event.event_id

    new = client.post("/api/admin/clubs", headers=admin, json={"name": "  Chess Club "})
    assert (new.status_code, new.json()["name"]) == (201, "Chess Club")
    other = new.json()["club_id"]
    assert code(client.post("/api/admin/clubs", headers=admin, json={"name": "Chess Club"})) == (409, "CLUB_EXISTS")
    taken = client.put(f"/api/admin/clubs/{other}", headers=admin, json={"name": "Test Club"})
    assert code(taken) == (409, "CLUB_EXISTS")

    client.put(f"/api/admin/clubs/{club_id}", headers=admin, json={"name": "Renamed"})
    assert client.get(f"/api/events/{event_id}").json()["club_name"] == "Renamed"
    assert code(client.delete(f"/api/admin/clubs/{club_id}", headers=admin)) == (409, "CLUB_IN_USE")

    body = {"title": "Chess night", "category": "ACADEMIC", "date": str(event.date), "start_time": "10:00:00",
            "end_time": "12:00:00", "location": "A", "capacity": 5, "club_id": other}
    assert code(client.post("/api/events", headers=org, json=body)) == (403, "NOT_CLUB_ORGANIZER")

    # one organizer, two clubs
    members = f"/api/admin/clubs/{other}/organizers"
    assert client.post(members, headers=admin, json={"user_id": organizer_id}).status_code == 204
    again = client.post(members, headers=admin, json={"user_id": organizer_id})
    assert code(again) == (409, "ALREADY_IN_CLUB")
    mine = client.get("/api/organizers/me/clubs", headers=org).json()
    assert [c["club_id"] for c in mine] == [club_id, other]
    created = client.post("/api/events", headers=org, json=body)
    assert (created.status_code, created.json()["club_id"]) == (201, other)
    listed = {c["club_id"]: c for c in client.get("/api/admin/clubs", headers=admin).json()}
    assert (listed[other]["organizer_count"], listed[other]["event_count"]) == (1, 1)

    # leaving the first club keeps the other; the last one cannot be left
    assert client.delete(f"/api/admin/clubs/{club_id}/organizers/{organizer_id}", headers=admin).status_code == 204
    account = client.get("/api/admin/organizers", headers=admin).json()[0]
    assert [c["club_id"] for c in account["clubs"]] == [other]
    last = client.delete(f"/api/admin/clubs/{other}/organizers/{organizer_id}", headers=admin)
    assert code(last) == (409, "LAST_CLUB")
    assert code(client.put(f"/api/events/{event_id}", headers=org, json=body)) == (403, "NOT_CLUB_ORGANIZER")

    empty = client.post("/api/admin/clubs", headers=admin, json={"name": "Empty"}).json()["club_id"]
    assert client.delete(f"/api/admin/clubs/{empty}", headers=admin).status_code == 204
    assert client.delete(f"/api/admin/organizers/{organizer_id}", headers=admin).status_code == 204


def test_organizer_who_is_also_a_student(client, db, organizer, make_event):
    event = make_event()
    event_id = event.event_id
    admin, plain = auth(make_admin(db)), auth(organizer)
    attend = f"/api/events/{event_id}/attend"
    count = select(Event.participant_count).where(Event.event_id == event_id)
    assert code(client.post(attend, headers=plain)) == (403, "STUDENT_ONLY")

    new = {"full_name": "S", "email": "s@test.edu", "password": "Student123", "club_name": "Test Club",
           "is_student": True}
    organizer_id = client.post("/api/admin/organizers", headers=admin, json=new).json()["user_id"]
    login = client.post("/api/auth/login", json={"email": "s@test.edu", "password": "Student123"}).json()
    assert (login["role"], login["user"]["is_student"]) == ("ORGANIZER", True)
    both = {"Authorization": f"Bearer {login['access_token']}"}

    # nothing is stored about them as a participant before they accept the privacy notice
    assert code(client.post(attend, headers=both)) == (403, "KVKK_REQUIRED")
    assert code(client.post(f"/api/events/{event_id}/calendar", headers=both)) == (403, "KVKK_REQUIRED")
    privacy = "/api/organizers/me/privacy"
    assert client.get(privacy, headers=both).json() == {"required": True}
    assert client.get(privacy, headers=plain).json() == {"required": False}
    assert client.post(f"{privacy}/accept", headers=both).status_code == 204
    assert client.get(privacy, headers=both).json() == {"required": False}

    assert client.post(attend, headers=both).status_code == 201
    assert client.post(f"/api/events/{event_id}/calendar", headers=both).status_code == 201
    assert client.get("/api/students/me/events", headers=both).json()["upcoming"][0]["event_id"] == event_id
    people = client.get(f"/api/events/{event_id}/participants", headers=both).json()
    assert [p["user_id"] for p in people] == [organizer_id]
    assert client.get("/api/admin/students", headers=admin).json() == []  # still listed as organizer

    assert client.delete(f"/api/admin/organizers/{organizer_id}", headers=admin).status_code == 204
    db.expire_all()
    assert db.scalar(count) == 0
