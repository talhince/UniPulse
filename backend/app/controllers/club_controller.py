"""Club listing, student club follows, and 1–5 star club ratings (5-event attendance rule)."""

from fastapi import APIRouter, Response
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.dependencies import ConsentingStudent, CurrentStudent, DbSession
from app.errors import api_error
from app.models import Club, ClubFollow, ClubRating, Event, EventCancellation, Registration
from app.schemas import (
    ClubOut,
    ClubRatingResponse,
    ClubRatingSummaryOut,
    ClubRatingWrite,
    MyClubRatingOut,
    MyClubsEngagementOut,
)

MIN_EVENTS_TO_RATE = 5

router = APIRouter(prefix="/clubs", tags=["Clubs"])


def _require_club(db: Session, club_id: int) -> Club:
    club = db.get(Club, club_id)
    if club is None:
        raise api_error(404, "CLUB_NOT_FOUND", "Kulüp bulunamadı.")
    return club


def _rating_summary(db: Session, club_id: int) -> tuple[float | None, int]:
    avg_val, count = db.execute(
        select(func.avg(ClubRating.score), func.count(ClubRating.student_id)).where(
            ClubRating.club_id == club_id
        )
    ).one()
    return (round(float(avg_val), 1) if avg_val is not None else None, int(count))


def _attended_club_events(db: Session, student_id: int, club_id: int) -> int:
    """Count distinct non-cancelled events of this club that the student registered for."""
    count = db.scalar(
        select(func.count(Registration.event_id.distinct()))
        .join(Event, Event.event_id == Registration.event_id)
        .outerjoin(EventCancellation, EventCancellation.event_id == Event.event_id)
        .where(
            Registration.student_id == student_id,
            Event.club_id == club_id,
            EventCancellation.event_id.is_(None),
        )
    )
    return int(count or 0)


@router.get("", response_model=list[ClubOut], summary="Kulüp listesi (filtre için)")
def list_clubs(db: DbSession):
    return db.scalars(select(Club).order_by(Club.name)).all()


@router.get("/ratings", response_model=list[ClubRatingSummaryOut], summary="Kulüp puan özetleri")
def list_club_ratings(db: DbSession):
    rows = db.execute(
        select(ClubRating.club_id, func.avg(ClubRating.score), func.count(ClubRating.student_id))
        .group_by(ClubRating.club_id)
        .order_by(ClubRating.club_id)
    ).all()
    return [
        ClubRatingSummaryOut(
            club_id=club_id,
            average=round(float(avg_val), 1) if avg_val is not None else None,
            count=int(cnt),
        )
        for club_id, avg_val, cnt in rows
    ]


@router.post("/{club_id}/follow", status_code=204, summary="Kulübü takip et (Student)")
def follow_club(club_id: int, student: CurrentStudent, db: DbSession):
    _require_club(db, club_id)
    db.execute(
        insert(ClubFollow)
        .values(student_id=student.user_id, club_id=club_id)
        .on_conflict_do_nothing(index_elements=["student_id", "club_id"])
    )
    db.commit()
    return Response(status_code=204)


@router.delete("/{club_id}/follow", status_code=204, summary="Kulüp takibini bırak (Student)")
def unfollow_club(club_id: int, student: CurrentStudent, db: DbSession):
    _require_club(db, club_id)
    db.execute(
        delete(ClubFollow).where(ClubFollow.student_id == student.user_id, ClubFollow.club_id == club_id)
    )
    db.commit()
    return Response(status_code=204)


@router.put("/{club_id}/rating", response_model=ClubRatingResponse, summary="Kulübü oyla 1–5 (Student, >=5 etkinlik)")
def rate_club(club_id: int, data: ClubRatingWrite, student: ConsentingStudent, db: DbSession):
    _require_club(db, club_id)
    attended = _attended_club_events(db, student.user_id, club_id)
    if attended < MIN_EVENTS_TO_RATE:
        raise api_error(
            403,
            "RATING_REQUIRES_ATTENDANCE",
            f"Bu kulübü oylamak için en az {MIN_EVENTS_TO_RATE} etkinliğine katılmış olmalısınız.",
        )
    stmt = insert(ClubRating).values(student_id=student.user_id, club_id=club_id, score=data.score)
    db.execute(
        stmt.on_conflict_do_update(
            index_elements=["student_id", "club_id"],
            set_={"score": data.score, "updated_at": func.now()},
        )
    )
    db.commit()
    avg_val, count = _rating_summary(db, club_id)
    return ClubRatingResponse(club_id=club_id, average=avg_val, count=count, my_score=data.score)


@router.delete("/{club_id}/rating", response_model=ClubRatingResponse, summary="Kulüp oyunu kaldır (Student)")
def delete_club_rating(club_id: int, student: CurrentStudent, db: DbSession):
    _require_club(db, club_id)
    db.execute(
        delete(ClubRating).where(ClubRating.student_id == student.user_id, ClubRating.club_id == club_id)
    )
    db.commit()
    avg_val, count = _rating_summary(db, club_id)
    return ClubRatingResponse(club_id=club_id, average=avg_val, count=count, my_score=None)


def student_club_engagement(db: Session, student_id: int) -> MyClubsEngagementOut:
    followed = list(
        db.scalars(
            select(ClubFollow.club_id)
            .where(ClubFollow.student_id == student_id)
            .order_by(ClubFollow.club_id)
        )
    )
    ratings = db.execute(
        select(ClubRating.club_id, ClubRating.score)
        .where(ClubRating.student_id == student_id)
        .order_by(ClubRating.club_id)
    ).all()
    return MyClubsEngagementOut(
        followed_club_ids=followed,
        ratings=[MyClubRatingOut(club_id=cid, score=score) for cid, score in ratings],
    )
