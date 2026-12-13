"""Word lists for the daily Wordle (English). Sources: app/words/README.md."""

from pathlib import Path

_DIR = Path(__file__).parent / "words"


def _load(name: str) -> tuple[str, ...]:
    return tuple((_DIR / name).read_text(encoding="utf-8").split())


ANSWERS = _load("answers.txt")
ALLOWED = frozenset(_load("allowed.txt"))
