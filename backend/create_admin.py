"""Create an SKS admin account.

Admins cannot be registered from the website. The password is asked for interactively
so it never ends up in shell history.

    python create_admin.py --name "SKS Office" --email sks@university.edu
"""

import argparse
import getpass
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select

from app.database import SessionLocal, init_db
from app.models import Admin, User
from app.schemas import MAX_PASSWORD_BYTES
from app.security import hash_password, validate_password_strength

MIN_LENGTH = 10  # this account can do everything, so ask for more than the public rule


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--name", required=True)
    parser.add_argument("--email", required=True)
    args = parser.parse_args()

    try:
        email = TypeAdapter(EmailStr).validate_python(args.email).lower()
    except ValidationError:
        sys.exit("Geçersiz e-posta adresi.")

    password = getpass.getpass("Şifre: ")
    if password != getpass.getpass("Şifre (tekrar): "):
        sys.exit("Şifreler aynı değil.")
    if (
        len(password) < MIN_LENGTH
        or not validate_password_strength(password)
        or len(password.encode("utf-8")) > MAX_PASSWORD_BYTES
    ):
        sys.exit(
            f"Şifre en az {MIN_LENGTH} karakter olmalı; 1 büyük harf, 1 küçük harf ve 1 rakam içermeli."
        )

    init_db()
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == email)) is not None:
            sys.exit("Bu e-posta adresi zaten kayıtlı.")
        db.add(Admin(full_name=args.name.strip(), email=email, password_hash=hash_password(password)))
        db.commit()
    print(f"Admin oluşturuldu: {email}")


if __name__ == "__main__":
    main()
