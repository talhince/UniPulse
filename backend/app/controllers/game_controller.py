"""GameController (D3): daily 5-letter Wordle, personal stats and Top 3."""

import hashlib
import hmac
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.clock import now_local
from app.config import settings
from app.dependencies import CurrentUser, DbSession
from app.errors import api_error
from app.models import User, WordleGame, WordleStatus
from app.schemas import (
    LeaderboardEntry,
    LetterResult,
    WordleGuessRequest,
    WordleGuessResponse,
    WordleRow,
    WordleStatsResponse,
    WordleTodayResponse,
)
from app.wordle_words import ALLOWED, ANSWERS

WORD_LENGTH = 5
MAX_ATTEMPTS = 6
ALPHABET = frozenset("abcdefghijklmnopqrstuvwxyz")


def normalize_guess(raw: str) -> str:
    """Lowercase. A Turkish keyboard types dotless "ı" / dotted "İ" on the I key; both mean "i"."""
    return raw.strip().replace("İ", "i").replace("ı", "i").lower()


def daily_word(day: date) -> str:
    """Same word for everyone on a given day; not predictable without the server secret."""
    digest = hmac.new(settings.JWT_SECRET_KEY.encode(), day.isoformat().encode(), hashlib.sha256)
    return ANSWERS[int.from_bytes(digest.digest()[:8], "big") % len(ANSWERS)]


def score_guess(guess: str, target: str) -> list[LetterResult]:
    """Exact matches first, so a repeated letter is never marked more often than it occurs."""
    result = [LetterResult.ABSENT] * len(guess)
    unmatched: list[str] = []
    for i, (g, t) in enumerate(zip(guess, target)):
        if g == t:
            result[i] = LetterResult.CORRECT
        else:
            unmatched.append(t)
    for i, g in enumerate(guess):
        if result[i] is not LetterResult.CORRECT and g in unmatched:
            result[i] = LetterResult.PRESENT
            unmatched.remove(g)
    return result


def current_streak(games: list[WordleGame], today: date) -> int:
    """Consecutive won days ending today, or yesterday while today's game is still open."""
    by_date = {g.game_date: g.status for g in games}
    day = today
    if by_date.get(day, WordleStatus.IN_PROGRESS) == WordleStatus.IN_PROGRESS:
        day -= timedelta(days=1)
    streak = 0
    while by_date.get(day) == WordleStatus.WON:
        streak += 1
        day -= timedelta(days=1)
    return streak


class GameController:
    def __init__(self, db: Session):
        self.db = db

    def guess(self, raw_guess: str, user: User) -> WordleGuessResponse:
        guess = normalize_guess(raw_guess)
        if len(guess) != WORD_LENGTH or not set(guess) <= ALPHABET:
            raise api_error(400, "INVALID_GUESS", "Tahmin 5 harften oluşmalıdır.")
        if guess not in ALLOWED:  # stops players probing letters with random strings
            raise api_error(400, "NOT_IN_WORD_LIST", "Bu kelime listede yok.")

        game = self._lock_todays_game(user.user_id, now_local().date())
        if game.status != WordleStatus.IN_PROGRESS:
            raise api_error(400, "GAME_OVER", "Bugünkü oyununuz tamamlandı. Yarın tekrar deneyin.")

        game.guesses = [*game.guesses, guess]  # reassign: in-place ARRAY changes aren't tracked
        game.attempts += 1
        if guess == game.target_word:
            game.status = WordleStatus.WON
        elif game.attempts >= MAX_ATTEMPTS:
            game.status = WordleStatus.LOST
        if game.status != WordleStatus.IN_PROGRESS:
            game.finished_at = datetime.now(timezone.utc)
        self.db.commit()

        return WordleGuessResponse(
            result=score_guess(guess, game.target_word),
            status=game.status,
            attempts=game.attempts,
        )

    def today(self, user: User) -> WordleTodayResponse:
        """Today's board, so it survives a change of device. Never creates a game."""
        game = self.db.scalar(
            select(WordleGame).where(
                WordleGame.user_id == user.user_id, WordleGame.game_date == now_local().date()
            )
        )
        if game is None:
            return WordleTodayResponse(guesses=[], status=WordleStatus.IN_PROGRESS, attempts=0)
        return WordleTodayResponse(
            guesses=[
                WordleRow(guess=guess, result=score_guess(guess, game.target_word))
                for guess in game.guesses
            ],
            status=game.status,
            attempts=game.attempts,
        )

    def stats(self, user: User) -> WordleStatsResponse:
        games = list(self.db.scalars(select(WordleGame).where(WordleGame.user_id == user.user_id)))
        finished = [g for g in games if g.status != WordleStatus.IN_PROGRESS]
        wins = sum(g.status == WordleStatus.WON for g in finished)
        return WordleStatsResponse(
            played=len(finished),
            win_rate=round(100 * wins / len(finished), 1) if finished else 0.0,
            streak=current_streak(games, now_local().date()),
            top3=self._top3(),
        )

    def _lock_todays_game(self, user_id: int, today: date) -> WordleGame:
        """Create today's game if missing, then lock it so parallel guesses can't exceed 6."""
        self.db.execute(
            insert(WordleGame)
            .values(
                user_id=user_id,
                game_date=today,
                target_word=daily_word(today),
                guesses=[],
                attempts=0,
                status=WordleStatus.IN_PROGRESS,
            )
            .on_conflict_do_nothing(index_elements=["user_id", "game_date"])
        )
        return self.db.scalars(
            select(WordleGame)
            .where(WordleGame.user_id == user_id, WordleGame.game_date == today)
            .with_for_update()
        ).one()

    def _top3(self) -> list[LeaderboardEntry]:
        """Most wins; ties go to the lower average number of attempts."""
        wins = func.count(WordleGame.game_id)
        avg_attempts = func.avg(WordleGame.attempts)
        users = User.__table__
        rows = self.db.execute(
            select(users.c.user_id, users.c.full_name, wins, avg_attempts)
            .join(WordleGame, WordleGame.user_id == users.c.user_id)
            .where(WordleGame.status == WordleStatus.WON)
            .group_by(users.c.user_id, users.c.full_name)
            .order_by(wins.desc(), avg_attempts.asc(), users.c.user_id)
            .limit(3)
        ).all()
        return [
            LeaderboardEntry(
                rank=rank,
                user_id=user_id,
                full_name=full_name,
                wins=win_count,
                avg_attempts=round(float(average), 2),
            )
            for rank, (user_id, full_name, win_count, average) in enumerate(rows, start=1)
        ]


# --------------------------------------------------------------------------- routes

router = APIRouter(prefix="/wordle", tags=["Wordle"])


@router.post("/guess", response_model=WordleGuessResponse, summary="Günün kelimesi için tahmin")
def guess(data: WordleGuessRequest, user: CurrentUser, db: DbSession):
    return GameController(db).guess(data.guess, user)


@router.get("/today", response_model=WordleTodayResponse, summary="Bugünkü oyunun durumu")
def today(user: CurrentUser, db: DbSession):
    return GameController(db).today(user)


@router.get("/stats", response_model=WordleStatsResponse, summary="İstatistikler ve Top 3")
def stats(user: CurrentUser, db: DbSession):
    return GameController(db).stats(user)
