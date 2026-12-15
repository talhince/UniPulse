"""Unit tests (D4). The database is replaced with a mock, so only our own logic is tested."""

from datetime import date, time, timedelta
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from app.clock import now_local
from app.controllers.event_controller import EventController
from app.controllers.game_controller import GameController, score_guess
from app.models import CalendarEntry, Club, ClubOrganizer, Event, Student
from app.schemas import EventWrite, LoginRequest, RegisterRequest
from app.security import hash_password
from app.services.auth_service import AuthService
from app.services.google_calendar_service import GoogleCalendarService
from app.services.registration_service import RegistrationService


def fake_event(days=3, capacity=10, count=0):
    return Event(event_id=1, club_id=1, title="Event", date=now_local().date() + timedelta(days),
                 start_time=time(10), end_time=time(12), capacity=capacity, participant_count=count)


def event_form(**changes):
    form = dict(title="AI Meetup", category="TECHNOLOGY", date=date(2027, 1, 15),
                start_time="14:00", end_time="16:00", location="B-101", capacity=50)
    return EventWrite(**(form | changes))


def error_code(error):
    return error.value.detail["code"]


# ---------------------------------------------------------------- 1. AuthService


def test_register_fails_if_email_already_exists():
    # Arrange: the database says this e-mail belongs to someone
    db = MagicMock()
    db.scalar.return_value = Student(email="ali@test.edu")
    form = RegisterRequest(full_name="Ali", email="ali@test.edu", password="Student123", kvkk_accepted=True)
    # Act
    with pytest.raises(HTTPException) as error:
        AuthService(db).register_student(form)
    # Assert
    assert error_code(error) == "EMAIL_TAKEN"
    db.add.assert_not_called()


def test_login_fails_with_wrong_password():
    db = MagicMock()
    db.scalar.return_value = Student(email="ali@test.edu", password_hash=hash_password("Student123"))
    with pytest.raises(HTTPException) as error:
        AuthService(db).login(LoginRequest(email="ali@test.edu", password="Wrong123"))
    assert error_code(error) == "INVALID_CREDENTIALS"


@pytest.mark.parametrize("password", ["student123", "STUDENT123", "StudentABC"])
def test_weak_password_is_rejected(password):
    with pytest.raises(ValueError):
        RegisterRequest(full_name="Ali", email="ali@test.edu", password=password, kvkk_accepted=True)


# ---------------------------------------------------------------- 2. RegistrationService


def test_attend_increases_participant_count():
    event, db = fake_event(count=4), MagicMock()
    db.scalar.side_effect = [event, None]  # the event, then "not registered yet"
    db.add.side_effect = lambda registration: setattr(registration, "registration_id", 1)
    result = RegistrationService(db).attend(1, Student(user_id=7))
    assert result.participant_count == 5
    db.commit.assert_called_once()


def test_attend_fails_if_event_is_full():
    # Arrange: an event with 10 places and 10 participants
    db = MagicMock()
    db.scalar.side_effect = [fake_event(capacity=10, count=10), None]
    # Act
    with pytest.raises(HTTPException) as error:
        RegistrationService(db).attend(1, Student(user_id=7))
    # Assert
    assert error_code(error) == "EVENT_FULL"
    db.commit.assert_not_called()


def test_attend_fails_if_event_has_ended():
    db = MagicMock()
    db.scalar.side_effect = [fake_event(days=-1), None]
    with pytest.raises(HTTPException) as error:
        RegistrationService(db).attend(1, Student(user_id=7))
    assert error_code(error) == "EVENT_ENDED"


# ---------------------------------------------------------------- 3. EventController


def test_organizer_creates_event_for_own_club():
    db, club = MagicMock(), Club(club_id=1, name="Computer Club")
    event = EventController(db).create_event(event_form(), ClubOrganizer(club_id=1, club=club))
    assert event.club is club and event.participant_count == 0
    db.commit.assert_called_once()


def test_organizer_cannot_edit_another_clubs_event():
    # Arrange: the event belongs to club 1, the organizer to club 2
    db = MagicMock()
    db.scalar.return_value = fake_event()
    # Act
    with pytest.raises(HTTPException) as error:
        EventController(db).update_event(1, event_form(), ClubOrganizer(club_id=2))
    # Assert
    assert error_code(error) == "NOT_CLUB_ORGANIZER"
    db.commit.assert_not_called()


@pytest.mark.parametrize("changes", [{"capacity": 0}, {"capacity": -5}, {"end_time": "13:00"}])
def test_invalid_event_form_is_rejected(changes):
    with pytest.raises(ValueError):
        event_form(**changes)


# ---------------------------------------------------------------- 4. GoogleCalendarService


def test_calendar_entry_is_created():
    db = MagicMock()
    db.scalar.side_effect = [fake_event(), None]
    entry, created = GoogleCalendarService().add_entry(db, 1, Student(user_id=7))
    assert created and entry.google_event_id
    db.add.assert_called_once()


def test_adding_to_calendar_twice_keeps_one_entry():
    # Arrange: the student already saved this event
    saved, db = CalendarEntry(entry_id=1), MagicMock()
    db.scalar.side_effect = [fake_event(), saved]
    # Act
    entry, created = GoogleCalendarService().add_entry(db, 1, Student(user_id=7))
    # Assert
    assert entry is saved and not created
    db.add.assert_not_called()


# ---------------------------------------------------------------- 5. GameController (Wordle)


def test_wordle_marks_letters():
    # Arrange
    target, guess = "apple", "alert"
    # Act
    result = [letter.value for letter in score_guess(guess, target)]
    # Assert: A is in the right place, L and E are in the word, R and T are not
    assert result == ["CORRECT", "PRESENT", "PRESENT", "ABSENT", "ABSENT"]


@pytest.mark.parametrize("word,code", [("abc", "INVALID_GUESS"), ("zzzzz", "NOT_IN_WORD_LIST")])
def test_wordle_rejects_bad_guess(word, code):
    db = MagicMock()
    with pytest.raises(HTTPException) as error:
        GameController(db).guess(word, Student(user_id=7))
    assert error_code(error) == code
    db.commit.assert_not_called()
