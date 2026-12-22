"""Pydantic request/response models (shapes follow /api-contract.json)."""

import datetime as dt
import enum
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StrictBool,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.models import EventCategory, UserRole, WordleStatus
from app.security import validate_password_strength

# bcrypt only uses the first 72 bytes of a password.
MAX_PASSWORD_BYTES = 72

def check_password_rules(value: str) -> str:
    if len(value.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise ValueError("Şifre en fazla 72 bayt olabilir.")
    if not validate_password_strength(value):
        raise ValueError("Şifre en az 1 büyük harf, 1 küçük harf ve 1 rakam içermelidir.")
    return value


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


# --------------------------------------------------------------------------- auth


class RegisterRequest(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "full_name": "Zeynep Ak",
                "email": "zeynep@unipulse.edu",
                "password": "Student123",
                "kvkk_accepted": True,
            }
        }
    )

    full_name: Name
    email: EmailStr
    password: str
    kvkk_accepted: StrictBool

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return check_password_rules(value)

    @field_validator("kvkk_accepted")
    @classmethod
    def check_kvkk(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Kayıt için KVKK metni onaylanmalıdır.")
        return value


class LoginRequest(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {"email": "ayse.organizer@unipulse.edu", "password": "Organizer123"}
        }
    )

    email: EmailStr
    password: str


class UserOut(BaseModel):
    user_id: int
    full_name: str
    email: str
    role: UserRole
    club_id: int | None = None  # only for ORGANIZER
    is_student: bool = False  # may attend events (students, and organizers flagged by SKS)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: UserRole
    user: UserOut


# --------------------------------------------------------------------------- events


class EventWrite(BaseModel):
    """Body of POST /events and PUT /events/{event_id}. The club comes from the JWT user."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "title": "AI Meetup",
                "description": "Yapay zeka buluşması",
                "category": "TECHNOLOGY",
                "date": "2027-01-15",
                "start_time": "14:00:00",
                "end_time": "16:00:00",
                "location": "B-101",
                "capacity": 50,
            }
        }
    )

    title: ShortText
    description: str | None = None
    category: EventCategory
    date: dt.date
    start_time: dt.time
    end_time: dt.time
    location: ShortText
    capacity: int = Field(gt=0, le=1_000_000)
    # Only used when creating: which of the organizer's clubs the event belongs to.
    club_id: int | None = None

    @field_validator("start_time", "end_time")
    @classmethod
    def check_naive_time(cls, value: dt.time) -> dt.time:
        if value.tzinfo is not None:
            raise ValueError("Saat, saat dilimi bilgisi olmadan gönderilmelidir (ör. 14:00:00).")
        return value

    @model_validator(mode="after")
    def check_time_order(self) -> "EventWrite":
        if self.end_time <= self.start_time:
            raise ValueError("end_time, start_time değerinden sonra olmalıdır.")
        return self


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    event_id: int
    title: str
    description: str | None
    category: EventCategory
    date: dt.date
    start_time: dt.time
    end_time: dt.time
    location: str
    capacity: int
    participant_count: int
    is_full: bool
    club_id: int
    club_name: str
    image_url: str | None = None
    is_cancelled: bool = False


# --------------------------------------------------------------------------- clubs


class ClubOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    club_id: int
    name: str


class ClubRatingWrite(BaseModel):
    score: int = Field(ge=1, le=5)


class ClubRatingSummaryOut(BaseModel):
    club_id: int
    average: float | None
    count: int


class ClubRatingResponse(ClubRatingSummaryOut):
    my_score: int | None = None


class MyClubRatingOut(BaseModel):
    club_id: int
    score: int


class MyClubsEngagementOut(BaseModel):
    followed_club_ids: list[int]
    ratings: list[MyClubRatingOut]


# --------------------------------------------------------------------------- registrations & calendar


class AttendResponse(BaseModel):
    registration_id: int
    participant_count: int


class CancelResponse(BaseModel):
    participant_count: int


class NoticeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    notice_id: int
    title: str
    date: dt.date


class MyEventsResponse(BaseModel):
    upcoming: list[EventOut]
    past: list[EventOut]
    cancelled: list[NoticeOut]


class CalendarEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    entry_id: int
    google_event_id: str


# --------------------------------------------------------------------------- wordle


class LetterResult(str, enum.Enum):
    CORRECT = "CORRECT"
    PRESENT = "PRESENT"
    ABSENT = "ABSENT"


class WordleGuessRequest(BaseModel):
    model_config = ConfigDict(json_schema_extra={"example": {"guess": "kalem"}})

    guess: Annotated[str, StringConstraints(max_length=32)]


class WordleGuessResponse(BaseModel):
    result: list[LetterResult]
    status: WordleStatus
    attempts: int


class WordleRow(BaseModel):
    guess: str
    result: list[LetterResult]


class WordleTodayResponse(BaseModel):
    guesses: list[WordleRow]
    status: WordleStatus
    attempts: int


class LeaderboardEntry(BaseModel):
    rank: int
    user_id: int
    full_name: str
    wins: int
    avg_attempts: float


class WordleStatsResponse(BaseModel):
    played: int
    win_rate: float  # percentage, 0-100
    streak: int
    top3: list[LeaderboardEntry]


# --------------------------------------------------------------------------- participants & admin


class ParticipantOut(BaseModel):
    user_id: int
    full_name: str
    email: str
    registered_at: dt.datetime


class OrganizerNotificationOut(BaseModel):
    event_id: int
    title: str
    date: dt.date
    reason: str
    cancelled_at: dt.datetime
    seen: bool


class CancelEventRequest(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)]


class AdminEventOut(EventOut):
    cancellation_reason: str | None
    cancelled_at: dt.datetime | None


class PasswordReset(BaseModel):
    password: str

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return check_password_rules(value)


class OrganizerCreate(PasswordReset):
    full_name: Name
    email: EmailStr
    club_name: Name
    is_student: bool = False


class PrivacyStatusOut(BaseModel):
    required: bool


class OrganizerAccountOut(BaseModel):
    user_id: int
    full_name: str
    email: str
    clubs: list[ClubOut]


class StudentAccountOut(BaseModel):
    user_id: int
    full_name: str
    email: str
    registration_count: int


class ClubWrite(BaseModel):
    name: Name


class AdminClubOut(BaseModel):
    club_id: int
    name: str
    organizer_count: int
    event_count: int


class ClubMember(BaseModel):
    user_id: int
