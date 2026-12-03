from fastapi import APIRouter
from sqlalchemy import select

from app.dependencies import DbSession
from app.models import Club
from app.schemas import ClubOut

router = APIRouter(prefix="/clubs", tags=["Clubs"])


@router.get("", response_model=list[ClubOut], summary="Kulüp listesi (filtre için)")
def list_clubs(db: DbSession):
    return db.scalars(select(Club).order_by(Club.name)).all()
