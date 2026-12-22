"""SQLAlchemy models (D3 SDD).

User is the polymorphic base (joined-table inheritance): common auth fields live in
`users`, role-specific fields in `students` / `club_organizers`. A single `users`
table keeps e-mail unique across roles and lets login query one table.
"""

import enum
from datetime import date, datetime, time

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class UserRole(str, enum.Enum):
    STUDENT = "STUDENT"
    ORGANIZER = "ORGANIZER"
    ADMIN = "ADMIN"  # the university's SKS office


class EventCategory(str, enum.Enum):
    TECHNOLOGY = "TECHNOLOGY"
    MUSIC = "MUSIC"
    SPORTS = "SPORTS"
    CAREER = "CAREER"
    ARTS = "ARTS"
    ACADEMIC = "ACADEMIC"


class WordleStatus(str, enum.Enum):
    IN_PROGRESS = "IN_PROGRESS"
    WON = "WON"
    LOST = "LOST"


# --------------------------------------------------------------------------- users


class User(Base):
    __tablename__ = "users"

    user_id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[UserRole] = mapped_column(Enum(UserRole, name="user_role"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    wordle_games: Mapped[list["WordleGame"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )

    __mapper_args__ = {"polymorphic_on": "role"}


class Student(User):
    __tablename__ = "students"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    kvkk_accepted: Mapped[bool] = mapped_column(default=False)

    registrations: Mapped[list["Registration"]] = relationship(
        back_populates="student", cascade="all, delete-orphan", passive_deletes=True
    )
    calendar_entries: Mapped[list["CalendarEntry"]] = relationship(
        back_populates="student", cascade="all, delete-orphan", passive_deletes=True
    )

    __mapper_args__ = {"polymorphic_identity": UserRole.STUDENT}


class ClubOrganizer(User):
    __tablename__ = "club_organizers"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    club_id: Mapped[int] = mapped_column(
        ForeignKey("clubs.club_id", ondelete="RESTRICT"), index=True
    )

    club: Mapped["Club"] = relationship(back_populates="organizers")
    # `club` is the first one; an organizer can belong to further clubs as well.
    extra_clubs: Mapped[list["Club"]] = relationship(secondary="organizer_clubs", lazy="selectin")

    __mapper_args__ = {"polymorphic_identity": UserRole.ORGANIZER}

    @property
    def clubs(self) -> list["Club"]:
        return [self.club, *self.extra_clubs]

    @property
    def club_ids(self) -> list[int]:
        return [self.club_id, *(club.club_id for club in self.extra_clubs)]


class Admin(User):
    """SKS staff. Needs no extra columns, so it lives in the users table alone."""

    __mapper_args__ = {"polymorphic_identity": UserRole.ADMIN}


# --------------------------------------------------------------------------- clubs & events


class Club(Base):
    __tablename__ = "clubs"

    club_id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    description: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    organizers: Mapped[list[ClubOrganizer]] = relationship(back_populates="club")
    events: Mapped[list["Event"]] = relationship(
        back_populates="club", cascade="all, delete-orphan", passive_deletes=True
    )


class OrganizerClub(Base):
    """Additional club memberships of an organizer."""

    __tablename__ = "organizer_clubs"

    organizer_id: Mapped[int] = mapped_column(
        ForeignKey("club_organizers.user_id", ondelete="CASCADE"), primary_key=True
    )
    club_id: Mapped[int] = mapped_column(
        ForeignKey("clubs.club_id", ondelete="RESTRICT"), primary_key=True
    )


class ClubFollow(Base):
    """A student following a club to filter its events on the main feed."""

    __tablename__ = "club_follows"

    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.user_id", ondelete="CASCADE"), primary_key=True
    )
    club_id: Mapped[int] = mapped_column(
        ForeignKey("clubs.club_id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ClubRating(Base):
    """A student's 1–5 star rating for a club (requires >= 5 attended events in that club)."""

    __tablename__ = "club_ratings"
    __table_args__ = (
        CheckConstraint("score >= 1 AND score <= 5", name="ck_club_rating_score_range"),
    )

    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.user_id", ondelete="CASCADE"), primary_key=True
    )
    club_id: Mapped[int] = mapped_column(
        ForeignKey("clubs.club_id", ondelete="CASCADE"), primary_key=True, index=True
    )
    score: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint("capacity > 0", name="ck_event_capacity_positive"),
        CheckConstraint(
            "participant_count >= 0 AND participant_count <= capacity",
            name="ck_event_participant_count_range",
        ),
        CheckConstraint("end_time > start_time", name="ck_event_time_order"),
    )

    event_id: Mapped[int] = mapped_column(primary_key=True)
    club_id: Mapped[int] = mapped_column(ForeignKey("clubs.club_id", ondelete="CASCADE"), index=True)
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("club_organizers.user_id", ondelete="SET NULL")
    )
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    category: Mapped[EventCategory] = mapped_column(
        Enum(EventCategory, name="event_category"), index=True
    )
    date: Mapped[date] = mapped_column(Date, index=True)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    location: Mapped[str] = mapped_column(String(200))
    capacity: Mapped[int] = mapped_column(Integer)
    # Denormalised counter, updated inside the SELECT ... FOR UPDATE transaction on attend.
    participant_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    club: Mapped[Club] = relationship(back_populates="events")
    creator: Mapped[ClubOrganizer | None] = relationship()
    registrations: Mapped[list["Registration"]] = relationship(
        back_populates="event", cascade="all, delete-orphan", passive_deletes=True
    )
    # Poster metadata is loaded with the event; the bytes themselves are deferred.
    image: Mapped["EventImage | None"] = relationship(
        lazy="selectin", cascade="all, delete-orphan", passive_deletes=True
    )
    calendar_entries: Mapped[list["CalendarEntry"]] = relationship(
        back_populates="event", cascade="all, delete-orphan", passive_deletes=True
    )

    cancellation: Mapped["EventCancellation | None"] = relationship(
        lazy="selectin", cascade="all, delete-orphan", passive_deletes=True
    )

    @property
    def is_cancelled(self) -> bool:
        return self.cancellation is not None

    @property
    def is_full(self) -> bool:
        return self.participant_count >= self.capacity

    @property
    def club_name(self) -> str:
        return self.club.name

    @property
    def image_url(self) -> str | None:
        """Path below the API base URL; the version changes whenever the poster is replaced."""
        if self.image is None:
            return None
        return f"/events/{self.event_id}/image?v={int(self.image.updated_at.timestamp() * 1000)}"


class EventImage(Base):
    """Event poster. Kept in the database so deployment needs no extra file volume."""

    __tablename__ = "event_images"

    event_id: Mapped[int] = mapped_column(
        ForeignKey("events.event_id", ondelete="CASCADE"), primary_key=True
    )
    content_type: Mapped[str] = mapped_column(String(20))
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EventCancellation(Base):
    """An event SKS has cancelled. The event stays, so everyone can see what happened."""

    __tablename__ = "event_cancellations"

    event_id: Mapped[int] = mapped_column(
        ForeignKey("events.event_id", ondelete="CASCADE"), primary_key=True
    )
    reason: Mapped[str] = mapped_column(String(500))
    cancelled_by: Mapped[int | None] = mapped_column(ForeignKey("users.user_id", ondelete="SET NULL"))
    cancelled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CancellationRead(Base):
    """An organizer has acknowledged a cancellation notice."""

    __tablename__ = "cancellation_reads"

    event_id: Mapped[int] = mapped_column(
        ForeignKey("event_cancellations.event_id", ondelete="CASCADE"), primary_key=True
    )
    organizer_id: Mapped[int] = mapped_column(
        ForeignKey("club_organizers.user_id", ondelete="CASCADE"), primary_key=True
    )


class Registration(Base):
    __tablename__ = "registrations"
    __table_args__ = (
        UniqueConstraint("student_id", "event_id", name="uq_registration_student_event"),
    )

    registration_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.user_id", ondelete="CASCADE"), index=True
    )
    event_id: Mapped[int] = mapped_column(
        ForeignKey("events.event_id", ondelete="CASCADE"), index=True
    )
    registered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    student: Mapped[Student] = relationship(back_populates="registrations")
    event: Mapped[Event] = relationship(back_populates="registrations")


class CalendarEntry(Base):
    __tablename__ = "calendar_entries"
    __table_args__ = (
        UniqueConstraint("student_id", "event_id", name="uq_calendar_student_event"),
    )

    entry_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.user_id", ondelete="CASCADE"), index=True
    )
    event_id: Mapped[int] = mapped_column(
        ForeignKey("events.event_id", ondelete="CASCADE"), index=True
    )
    # Google Calendar event id; needed to remove the entry when the Event is deleted.
    google_event_id: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    student: Mapped[Student] = relationship(back_populates="calendar_entries")
    event: Mapped[Event] = relationship(back_populates="calendar_entries")


class CancellationNotice(Base):
    """Tells a registered student that an organizer deleted the event.

    Title and date are copied because the event row (and its registrations) are gone.
    """

    __tablename__ = "cancellation_notices"

    notice_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.user_id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    date: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# --------------------------------------------------------------------------- wordle


class WordleGame(Base):
    __tablename__ = "wordle_games"
    __table_args__ = (
        UniqueConstraint("user_id", "game_date", name="uq_wordle_user_date"),
        CheckConstraint("attempts >= 0 AND attempts <= 6", name="ck_wordle_attempts_range"),
    )

    game_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="CASCADE"), index=True)
    game_date: Mapped[date] = mapped_column(Date, index=True)
    target_word: Mapped[str] = mapped_column(String(5))
    guesses: Mapped[list[str]] = mapped_column(ARRAY(String(5)), default=list, server_default="{}")
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    status: Mapped[WordleStatus] = mapped_column(
        Enum(WordleStatus, name="wordle_status"), default=WordleStatus.IN_PROGRESS
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship(back_populates="wordle_games")
