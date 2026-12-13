"""Shared FastAPI dependencies: current user and role guard."""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.errors import api_error
from app.models import Admin, ClubOrganizer, Student, User
from app.services.auth_service import AuthService
from app.services.student_access import consent_pending, is_student

DbSession = Annotated[Session, Depends(get_db)]

_bearer = HTTPBearer(auto_error=False, description="POST /api/auth/login ile alınan access_token")


def get_current_user(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    if credentials is None:
        raise api_error(
            401, "NOT_AUTHENTICATED", "Bearer token gerekli.", headers={"WWW-Authenticate": "Bearer"}
        )
    return AuthService(db).get_user_from_token(credentials.credentials)


def get_current_organizer(user: Annotated[User, Depends(get_current_user)]) -> ClubOrganizer:
    if not isinstance(user, ClubOrganizer):
        raise api_error(403, "ORGANIZER_ONLY", "Bu işlem yalnızca kulüp organizatörlerine açıktır.")
    return user


def get_current_student(db: DbSession, user: Annotated[User, Depends(get_current_user)]) -> User:
    """A student, or an organizer who is also one. Callers only need `user_id`."""
    if not isinstance(user, Student) and not is_student(db, user.user_id):
        raise api_error(403, "STUDENT_ONLY", "Bu işlem yalnızca öğrencilere açıktır.")
    return user


def get_consenting_student(db: DbSession, user: Annotated[User, Depends(get_current_student)]) -> User:
    """For actions that store new personal data about the person as a participant."""
    if not isinstance(user, Student) and consent_pending(db, user.user_id):
        raise api_error(403, "KVKK_REQUIRED", "Önce KVKK aydınlatma metnini onaylamalısınız.")
    return user


def get_current_admin(user: Annotated[User, Depends(get_current_user)]) -> Admin:
    if not isinstance(user, Admin):
        raise api_error(403, "ADMIN_ONLY", "Bu işlem yalnızca SKS yöneticilerine açıktır.")
    return user


def get_current_manager(user: Annotated[User, Depends(get_current_user)]) -> ClubOrganizer | Admin:
    """Someone who can manage events: an organizer (own club only) or an admin (any)."""
    if not isinstance(user, (ClubOrganizer, Admin)):
        raise api_error(403, "ORGANIZER_ONLY", "Bu işlem yalnızca kulüp organizatörlerine açıktır.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
CurrentStudent = Annotated[User, Depends(get_current_student)]
ConsentingStudent = Annotated[User, Depends(get_consenting_student)]
CurrentOrganizer = Annotated[ClubOrganizer, Depends(get_current_organizer)]
CurrentAdmin = Annotated[Admin, Depends(get_current_admin)]
CurrentManager = Annotated[ClubOrganizer | Admin, Depends(get_current_manager)]
