from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.clock import now_local
from app.controllers import game_controller
from app.controllers.game_controller import normalize_guess, score_guess
from app.models import WordleGame, WordleStatus
from app.wordle_words import ANSWERS

from .conftest import auth

C, P, A = "CORRECT", "PRESENT", "ABSENT"
WRONG = "zzzzz"


@pytest.fixture
def target(monkeypatch):
    monkeypatch.setattr(game_controller, "daily_word", lambda day: "kalem")
    return "kalem"


def guess(client, user, word):
    return client.post("/api/wordle/guess", json={"guess": word}, headers=auth(user))


def test_word_pool_is_valid():
    assert len(set(ANSWERS)) == len(ANSWERS) > 100
    for word in ANSWERS:
        assert len(word) == 5 and normalize_guess(word) == word


def test_daily_word_is_stable_per_day():
    today = now_local().date()
    assert game_controller.daily_word(today) == game_controller.daily_word(today)
    assert len({game_controller.daily_word(today + timedelta(d)) for d in range(30)}) > 1


@pytest.mark.parametrize("word,answer,expected", [
    ("kalem", "kalem", [C, C, C, C, C]),
    ("melak", "kalem", [P, P, C, P, P]),
    ("aaaaa", "kalem", [A, C, A, A, A]),
    ("lllxx", "kalem", [A, A, C, A, A]),
    ("eexxx", "kalem", [P, A, A, A, A]),
])
def test_scoring(word, answer, expected):
    assert [r.value for r in score_guess(word, answer)] == expected


def test_turkish_casing():
    assert normalize_guess(" ÇİÇEK ") == "çiçek"
    assert normalize_guess("IRMAK") == "ırmak"


def test_win_then_game_over(client, make_student, target):
    user = make_student()
    first = guess(client, user, "MELAK").json()
    assert first == {"result": [P, P, C, P, P], "status": "IN_PROGRESS", "attempts": 1}
    assert guess(client, user, target).json() == {"result": [C] * 5, "status": "WON", "attempts": 2}
    over = guess(client, user, target)
    assert (over.status_code, over.json()["detail"]["code"]) == (400, "GAME_OVER")


def test_lose_after_six_and_organizer_can_play(client, organizer, target):
    statuses = [guess(client, organizer, WRONG).json()["status"] for _ in range(6)]
    assert statuses == ["IN_PROGRESS"] * 5 + ["LOST"]
    assert guess(client, organizer, WRONG).status_code == 400


def test_invalid_guess_costs_no_attempt(client, make_student, target):
    user = make_student()
    for bad in ["abc", "abcdef", "ab1de", "ab de", ""]:
        assert guess(client, user, bad).json()["detail"]["code"] == "INVALID_GUESS", bad
    assert guess(client, user, WRONG).json()["attempts"] == 1
    assert client.post("/api/wordle/guess", json={"guess": WRONG}).status_code == 401
    assert client.get("/api/wordle/stats").status_code == 401


def test_concurrent_guesses_stop_at_six(client, make_student, target):
    user = make_student()
    with ThreadPoolExecutor(12) as pool:
        responses = list(pool.map(lambda _: guess(client, user, WRONG), range(12)))
    assert sorted(r.status_code for r in responses) == [200] * 6 + [400] * 6
    assert sorted(r.json()["attempts"] for r in responses if r.status_code == 200) == [1, 2, 3, 4, 5, 6]


def test_stats_and_top3(client, db, make_student):
    today = now_local().date()
    users = [make_student() for _ in range(5)]
    W, L, I = WordleStatus.WON, WordleStatus.LOST, WordleStatus.IN_PROGRESS

    def history(user, games):  # (days_ago, status, attempts)
        db.add_all(WordleGame(user_id=user.user_id, game_date=today - timedelta(ago),
                              target_word="kalem", guesses=[], attempts=n, status=s)
                   for ago, s, n in games)

    history(users[0], [(0, I, 1), (1, W, 3), (2, W, 3), (3, L, 6), (4, W, 3)])  # 3 wins, avg 3
    history(users[1], [(0, W, 2), (2, W, 2), (3, W, 2)])  # 3 wins, avg 2; gap yesterday
    history(users[2], [(0, L, 6), (1, W, 1)])  # 1 win, avg 1
    history(users[3], [(1, W, 5)])  # 1 win, avg 5 -> outside top 3
    db.commit()

    def stats(i):
        return client.get("/api/wordle/stats", headers=auth(users[i])).json()

    first = stats(0)
    assert (first["played"], first["win_rate"], first["streak"]) == (4, 75.0, 2)
    assert [(t["rank"], t["user_id"], t["wins"]) for t in first["top3"]] == [
        (1, users[1].user_id, 3), (2, users[0].user_id, 3), (3, users[2].user_id, 1)]
    assert stats(1)["streak"] == 1
    assert stats(2)["streak"] == 0
    empty = stats(4)
    assert (empty["played"], empty["win_rate"], empty["streak"]) == (0, 0.0, 0)
