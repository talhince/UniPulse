import re

import bcrypt

_PASSWORD_RE = re.compile(r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$")


def validate_password_strength(password: str) -> bool:
    """D3 rule: at least 1 uppercase, 1 lowercase and 1 digit."""
    return bool(_PASSWORD_RE.match(password))


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
