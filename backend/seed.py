"""Create tables and insert sample data.

Usage (from /backend):
    python seed.py          # idempotent: creates tables, inserts only missing rows
    python seed.py --reset  # drops all tables first, then seeds from scratch
"""

import sys
from datetime import date, time, timedelta

from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.database import Base, SessionLocal, engine, init_db
from app.models import (
    Club,
    ClubOrganizer,
    Event,
    EventCategory,
    Registration,
    Student,
)
from app.security import hash_password, validate_password_strength

CLUBS = [
    ("Computer Science Club", "Yazılım, yapay zeka ve hackathon etkinlikleri."),
    ("Music Society", "Konserler, jam session'lar ve müzik atölyeleri."),
    ("Career & Sports Club", "Kariyer günleri ve spor turnuvaları."),
]

ORGANIZERS = [
    # (full_name, email, password, club_name)
    ("Ayşe Yılmaz", "ayse.organizer@unipulse.edu", "Organizer123", "Computer Science Club"),
    ("Mehmet Demir", "mehmet.organizer@unipulse.edu", "Organizer123", "Music Society"),
]

STUDENT = ("Ali Kaya", "ali.student@unipulse.edu", "Student123")


def _events(today: date) -> list[dict]:
    return [
        dict(club="Computer Science Club", title="Intro to FastAPI Workshop",
             description="Sıfırdan REST API geliştirme atölyesi.", category=EventCategory.TECHNOLOGY,
             date=today + timedelta(days=3), start_time=time(14, 0), end_time=time(16, 0),
             location="Engineering Building B-101", capacity=40),
        dict(club="Computer Science Club", title="Campus Hackathon 2026",
             description="24 saatlik takım hackathonu.", category=EventCategory.ACADEMIC,
             date=today + timedelta(days=10), start_time=time(9, 0), end_time=time(21, 0),
             location="Library Hall", capacity=1),  # capacity 1 -> full after seed (EVENT_FULL test)
        dict(club="Music Society", title="Acoustic Night",
             description="Öğrenci grupları ile akustik konser.", category=EventCategory.MUSIC,
             date=today + timedelta(days=5), start_time=time(19, 0), end_time=time(22, 0),
             location="Open Air Theatre", capacity=150),
        dict(club="Career & Sports Club", title="Career Day: Tech Companies",
             description="Sektör temsilcileri ile tanışma.", category=EventCategory.CAREER,
             date=today + timedelta(days=14), start_time=time(10, 0), end_time=time(17, 0),
             location="Congress Center", capacity=300),
        dict(club="Career & Sports Club", title="Inter-Faculty Football Cup",
             description="Fakülteler arası futbol turnuvası.", category=EventCategory.SPORTS,
             date=today - timedelta(days=7), start_time=time(15, 0), end_time=time(18, 0),
             location="Campus Stadium", capacity=60),  # past event -> MyEvents "Past" tab
    ]


# Student registrations: one past event and the capacity-1 event (makes it full).
STUDENT_REGISTRATIONS = ["Inter-Faculty Football Cup", "Campus Hackathon 2026"]


def seed(db: Session) -> None:
    clubs: dict[str, Club] = {}
    for name, description in CLUBS:
        club = db.scalar(select(Club).where(Club.name == name))
        if club is None:
            club = Club(name=name, description=description)
            db.add(club)
        clubs[name] = club
    db.flush()

    organizers: dict[str, ClubOrganizer] = {}
    for full_name, email, password, club_name in ORGANIZERS:
        assert validate_password_strength(password)
        org = db.scalar(select(ClubOrganizer).where(ClubOrganizer.email == email))
        if org is None:
            org = ClubOrganizer(full_name=full_name, email=email,
                                password_hash=hash_password(password), club=clubs[club_name])
            db.add(org)
        organizers[club_name] = org

    full_name, email, password = STUDENT
    assert validate_password_strength(password)
    student = db.scalar(select(Student).where(Student.email == email))
    if student is None:
        student = Student(full_name=full_name, email=email,
                          password_hash=hash_password(password), kvkk_accepted=True)
        db.add(student)
    db.flush()

    events: dict[str, Event] = {}
    for data in _events(date.today()):
        club = clubs[data.pop("club")]
        event = db.scalar(select(Event).where(Event.title == data["title"], Event.club_id == club.club_id))
        if event is None:
            event = Event(club=club, creator=organizers.get(club.name), participant_count=0, **data)
            db.add(event)
        events[event.title] = event
    db.flush()

    for title in STUDENT_REGISTRATIONS:
        event = events[title]
        exists = db.scalar(select(Registration).where(
            Registration.student_id == student.user_id, Registration.event_id == event.event_id))
        if exists is None and event.participant_count < event.capacity:
            db.add(Registration(student=student, event=event))
            event.participant_count += 1

    db.commit()


def main() -> None:
    if "--reset" in sys.argv:
        from app import models  # noqa: F401

        Base.metadata.drop_all(bind=engine)
        print("Dropped all tables.")

    init_db()
    with SessionLocal() as db:
        seed(db)

    tables = sorted(inspect(engine).get_table_names())
    print(f"Tables ({len(tables)}): {', '.join(tables)}")
    with SessionLocal() as db:
        for model in (Club, ClubOrganizer, Student, Event, Registration):
            print(f"  {model.__name__:<14} {len(db.scalars(select(model)).all())}")
    print("Seed completed.")


if __name__ == "__main__":
    main()
