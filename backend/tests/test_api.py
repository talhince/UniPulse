"""API tests (D4). Real HTTP requests against the app and a separate PostgreSQL test database."""

from .conftest import auth

STUDENT = {"full_name": "Ali Kaya", "email": "ali@test.edu", "password": "Student123", "kvkk_accepted": True}
EVENT = {"title": "AI Meetup", "category": "TECHNOLOGY", "date": "2027-01-15", "start_time": "14:00",
         "end_time": "16:00", "location": "B-101", "capacity": 50}


# POST /api/auth/register


def test_register_valid(client):
    response = client.post("/api/auth/register", json=STUDENT)
    assert response.status_code == 201
    assert response.json()["role"] == "STUDENT"
    assert "password" not in response.text


def test_register_weak_password(client):
    assert client.post("/api/auth/register", json=STUDENT | {"password": "abc"}).status_code == 422


def test_register_same_email_twice(client):
    client.post("/api/auth/register", json=STUDENT)
    assert client.post("/api/auth/register", json=STUDENT).status_code == 409


# POST /api/auth/login


def test_login_valid(client):
    client.post("/api/auth/register", json=STUDENT)
    response = client.post("/api/auth/login", json={"email": "ali@test.edu", "password": "Student123"})
    assert response.status_code == 200
    assert response.json()["access_token"]


def test_login_wrong_password(client):
    client.post("/api/auth/register", json=STUDENT)
    response = client.post("/api/auth/login", json={"email": "ali@test.edu", "password": "Wrong123"})
    assert response.status_code == 401


def test_login_missing_password(client):
    assert client.post("/api/auth/login", json={"email": "ali@test.edu"}).status_code == 422


# POST /api/events


def test_create_event_valid(client, organizer):
    response = client.post("/api/events", json=EVENT, headers=auth(organizer))
    assert response.status_code == 201
    assert response.json()["club_name"] == "Test Club"


def test_create_event_missing_title(client, organizer):
    form = {key: value for key, value in EVENT.items() if key != "title"}
    assert client.post("/api/events", json=form, headers=auth(organizer)).status_code == 422


def test_create_event_negative_capacity(client, organizer):
    response = client.post("/api/events", json=EVENT | {"capacity": -5}, headers=auth(organizer))
    assert response.status_code == 422


def test_create_event_without_login(client):
    assert client.post("/api/events", json=EVENT).status_code == 401


def test_create_event_as_student(client, make_student):
    assert client.post("/api/events", json=EVENT, headers=auth(make_student())).status_code == 403


# GET /api/events


def test_list_events_with_category_filter(client, organizer):
    client.post("/api/events", json=EVENT, headers=auth(organizer))
    client.post("/api/events", json=EVENT | {"title": "Concert", "category": "MUSIC"}, headers=auth(organizer))
    assert len(client.get("/api/events").json()) == 2
    assert [e["title"] for e in client.get("/api/events?category=MUSIC").json()] == ["Concert"]


def test_list_events_unknown_category(client):
    assert client.get("/api/events?category=COOKING").status_code == 422


# POST /api/events/{id}/attend


def test_attend_valid(client, make_event, make_student):
    response = client.post(f"/api/events/{make_event().event_id}/attend", headers=auth(make_student()))
    assert response.status_code == 201
    assert response.json()["participant_count"] == 1


def test_attend_full_event(client, make_event, make_student):
    url = f"/api/events/{make_event(capacity=1).event_id}/attend"
    client.post(url, headers=auth(make_student()))
    response = client.post(url, headers=auth(make_student()))
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "EVENT_FULL"


def test_attend_without_login(client, make_event):
    assert client.post(f"/api/events/{make_event().event_id}/attend").status_code == 401
