from fastapi import APIRouter

from app.dependencies import DbSession
from app.schemas import LoginRequest, LoginResponse, RegisterRequest, UserOut
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.post("/register", response_model=UserOut, status_code=201, summary="Öğrenci kaydı")
def register(data: RegisterRequest, db: DbSession):
    return AuthService(db).register_student(data)


@router.post("/login", response_model=LoginResponse, summary="Giriş ve JWT üretimi")
def login(data: LoginRequest, db: DbSession):
    return AuthService(db).login(data)
