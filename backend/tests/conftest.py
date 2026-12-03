"""Tests run against a separate PostgreSQL database (row locks cannot be tested on SQLite).

Start the DB with `docker compose up -d`, then from /backend:  python -m pytest
Override the location with TEST_DATABASE_URL; the database name must end in "_test"
because every test drops and recreates all tables.
"""

import os
from datetime import time, timedelta

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

TEST_URL = make_url(
    os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql+psycopg2://unipulse_user:unipulse_password@localhost:5432/unipulse_test",
    )
)
assert TEST_URL.database.endswith("_test"), "refusing to run against a non-test database"

# Must happen before anything imports app.config.
os.environ["DATABASE_URL"] = TEST_URL.render_as_string(hide_password=False)
os.environ["JWT_SECRET_KEY"] = "test-secret-key-that-is-at-least-32-bytes"

_admin = create_engine(TEST_URL.set(database="postgres"), isolation_level="AUTOCOMMIT")
with _admin.connect() as conn:
    if not conn.scalar(text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": TEST_URL.database}):
        conn.execute(text(f'CREATE DATABASE "{TEST_URL.database}"'))
_admin.dispose()

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.clock import now_local  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Club, ClubOrganizer, Event, EventCategory, Student  # noqa: E402
from app.services.auth_service import AuthService  # noqa: E402


@pytest.fixture
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as test_client:  # lifespan creates the tables
        yield test_client


@pytest.fixture
def db(client):
    with SessionLocal() as session:
        yield session


def auth(user) -> dict:
    return {"Authorization": f"Bearer {AuthService.create_access_token(user)}"}


@pytest.fixture
def make_student(db):
    count = 0

    def make() -> Student:
        nonlocal count
        count += 1
        student = Student(full_name=f"Student {count}", email=f"s{count}@test.edu",
                          password_hash="x", kvkk_accepted=True)
        db.add(student)
        db.commit()
        return student

    return make


@pytest.fixture
def organizer(db):
    org = ClubOrganizer(full_name="Org", email="org@test.edu", password_hash="x",
                        club=Club(name="Test Club"))
    db.add(org)
    db.commit()
    return org


@pytest.fixture
def make_event(db, organizer):
    def make(days: int = 3, capacity: int = 10, title: str = "Event") -> Event:
        event = Event(club=organizer.club, creator=organizer, title=title,
                      category=EventCategory.TECHNOLOGY,
                      date=now_local().date() + timedelta(days=days),
                      start_time=time(10), end_time=time(12), location="B-1",
                      capacity=capacity, participant_count=0)
        db.add(event)
        db.commit()
        return event

    return make
