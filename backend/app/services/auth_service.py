"""AuthService (D3): student registration, login and JWT handling."""

from datetime import datetime, timedelta, timezone

import jwt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.errors import api_error
from app.models import ClubOrganizer, Student, User
from app.schemas import LoginRequest, LoginResponse, RegisterRequest, UserOut
from app.security import hash_password, verify_password
from app.services.student_access import is_student

# Verified against when the e-mail is unknown, so both failures take similar time.
_DUMMY_HASH = hash_password("Dummy-Password-1")


def _unauthorized(code: str, message: str):
    return api_error(401, code, message, headers={"WWW-Authenticate": "Bearer"})


class AuthService:
    def __init__(self, db: Session):
        self.db = db

    def register_student(self, data: RegisterRequest) -> UserOut:
        """Public registration always creates a STUDENT; organizers are created by the system."""
        email = data.email.lower()
        if self._find_by_email(email) is not None:
            raise self._email_taken()

        student = Student(
            full_name=data.full_name,
            email=email,
            password_hash=hash_password(data.password),
            kvkk_accepted=data.kvkk_accepted,
        )
        self.db.add(student)
        try:
            self.db.commit()
        except IntegrityError:  # concurrent registration with the same e-mail
            self.db.rollback()
            raise self._email_taken()
        return self.to_user_out(student)

    def login(self, data: LoginRequest) -> LoginResponse:
        user = self._find_by_email(data.email.lower())
        password_hash = user.password_hash if user else _DUMMY_HASH
        if not verify_password(data.password, password_hash) or user is None:
            raise _unauthorized("INVALID_CREDENTIALS", "E-posta veya şifre hatalı.")
        return LoginResponse(
            access_token=self.create_access_token(user),
            role=user.role,
            user=self.to_user_out(user),
        )

    @staticmethod
    def create_access_token(user: User) -> str:
        now = datetime.now(timezone.utc)
        payload = {
            "sub": str(user.user_id),
            "role": user.role.value,
            "iat": now,
            "exp": now + timedelta(minutes=settings.JWT_EXPIRE_MINUTES),
        }
        return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)

    def get_user_from_token(self, token: str) -> User:
        try:
            payload = jwt.decode(
                token,
                settings.JWT_SECRET_KEY,
                algorithms=[settings.JWT_ALGORITHM],
                options={"require": ["sub", "exp"]},
            )
            user_id = int(payload["sub"])
        except (jwt.InvalidTokenError, ValueError):
            raise _unauthorized("INVALID_TOKEN", "Geçersiz veya süresi dolmuş token.")
        user = self.db.get(User, user_id)
        if user is None:
            raise _unauthorized("INVALID_TOKEN", "Token'a ait kullanıcı bulunamadı.")
        return user

    def to_user_out(self, user: User) -> UserOut:
        return UserOut(
            user_id=user.user_id,
            full_name=user.full_name,
            email=user.email,
            role=user.role,
            club_id=user.club_id if isinstance(user, ClubOrganizer) else None,
            is_student=is_student(self.db, user.user_id),
        )

    def _find_by_email(self, email: str) -> User | None:
        return self.db.scalar(select(User).where(User.email == email))

    @staticmethod
    def _email_taken():
        return api_error(409, "EMAIL_TAKEN", "Bu e-posta adresi zaten kayıtlı.")
