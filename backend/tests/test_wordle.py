from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.clock import now_local
from app.controllers import game_controller
from app.controllers.game_controller import normalize_guess, score_guess
from app.models import WordleGame, WordleStatus
from app.wordle_words import ALLOWED, ANSWERS

from .conftest import auth

C, P, A = "CORRECT", "PRESENT", "ABSENT"
WRONG = "pious"  # a real word that shares no letter with the target


@pytest.fixture
def target(monkeypatch):
    monkeypatch.setattr(game_controller, "daily_word", lambda day: "crane")
    return "crane"


def guess(client, user, word):
    return client.post("/api/wordle/guess", json={"guess": word}, headers=auth(user))


def test_word_lists_are_valid():
    assert len(set(ANSWERS)) == len(ANSWERS) > 1000
    assert len(ALLOWED) > 8000 and set(ANSWERS) <= ALLOWED
    for word in ALLOWED:
        assert len(word) == 5 and word.isascii() and word.isalpha() and word.islower()


def test_daily_word_is_stable_per_day():
    today = now_local().date()
    assert game_controller.daily_word(today) == game_controller.daily_word(today)
    assert len({game_controller.daily_word(today + timedelta(d)) for d in range(30)}) > 1


@pytest.mark.parametrize("word,answer,expected", [
    ("crane", "crane", [C, C, C, C, C]),
    ("nacre", "crane", [P, P, P, P, C]),
    ("eerie", "crane", [A, A, P, A, C]),  # one "e" in the target, so only one is marked
    ("geese", "those", [A, A, A, C, C]),
])
def test_scoring(word, answer, expected):
    assert [r.value for r in score_guess(word, answer)] == expected


def test_casing_including_turkish_keyboard():
    assert normalize_guess(" CRANE ") == "crane"
    assert normalize_guess("PİOUS") == normalize_guess("pıous") == "pious"


def test_random_letters_are_rejected_without_using_an_attempt(client, make_student, target):
    user = make_student()
    for nonsense in ["zzzzz", "qwert", "aeiou", "asdfg"]:
        response = guess(client, user, nonsense)
        assert (response.status_code, response.json()["detail"]["code"]) == (400, "NOT_IN_WORD_LIST")
    assert guess(client, user, WRONG).json()["attempts"] == 1


def test_malformed_guess_costs_no_attempt(client, make_student, target):
    user = make_student()
    for bad in ["abc", "abcdef", "ab1de", "ab de", "çiçek", ""]:
        assert guess(client, user, bad).json()["detail"]["code"] == "INVALID_GUESS", bad
    assert guess(client, user, WRONG).json()["attempts"] == 1
    assert client.post("/api/wordle/guess", json={"guess": WRONG}).status_code == 401
    assert client.get("/api/wordle/stats").status_code == 401


def test_win_then_game_over(client, make_student, target):
    user = make_student()
    first = guess(client, user, "NACRE").json()
    assert first == {"result": [P, P, P, P, C], "status": "IN_PROGRESS", "attempts": 1}
    assert guess(client, user, target).json() == {"result": [C] * 5, "status": "WON", "attempts": 2}
    over = guess(client, user, target)
    assert (over.status_code, over.json()["detail"]["code"]) == (400, "GAME_OVER")


def test_lose_after_six_and_organizer_can_play(client, organizer, target):
    statuses = [guess(client, organizer, WRONG).json()["status"] for _ in range(6)]
    assert statuses == ["IN_PROGRESS"] * 5 + ["LOST"]
    assert guess(client, organizer, WRONG).status_code == 400


def test_concurrent_guesses_stop_at_six(client, make_student, target):
    user = make_student()
    with ThreadPoolExecutor(12) as pool:
        responses = list(pool.map(lambda _: guess(client, user, WRONG), range(12)))
    assert sorted(r.status_code for r in responses) == [200] * 6 + [400] * 6
    assert sorted(r.json()["attempts"] for r in responses if r.status_code == 200) == [1, 2, 3, 4, 5, 6]


def test_today_restores_the_board(client, make_student, target):
    user = make_student()

    def today():
        return client.get("/api/wordle/today", headers=auth(user)).json()

    assert today() == {"guesses": [], "status": "IN_PROGRESS", "attempts": 0}
    guess(client, user, "nacre")
    assert today() == {
        "guesses": [{"guess": "nacre", "result": [P, P, P, P, C]}],
        "status": "IN_PROGRESS",
        "attempts": 1,
    }
    assert client.get("/api/wordle/today").status_code == 401


def test_stats_and_top3(client, db, make_student):
    today = now_local().date()
    users = [make_student() for _ in range(5)]
    W, L, I = WordleStatus.WON, WordleStatus.LOST, WordleStatus.IN_PROGRESS

    def history(user, games):  # (days_ago, status, attempts)
        db.add_all(WordleGame(user_id=user.user_id, game_date=today - timedelta(ago),
                              target_word="crane", guesses=[], attempts=n, status=s)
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
