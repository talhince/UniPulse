"""Create a club organizer account (and the club if it does not exist yet).

Public registration only creates students, and seed.py uses well-known passwords,
so this is how real organizer accounts are made. The password is asked for
interactively so it never ends up in shell history.

    python create_organizer.py --club "Computer Science Club" --name "Full Name" --email a@b.edu
"""

import argparse
import getpass
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select

from app.database import SessionLocal, init_db
from app.models import Club, ClubOrganizer, User
from app.schemas import MAX_PASSWORD_BYTES
from app.security import hash_password, validate_password_strength


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--club", required=True)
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
    if not validate_password_strength(password) or len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        sys.exit("Şifre en az 1 büyük harf, 1 küçük harf ve 1 rakam içermeli (en fazla 72 bayt).")

    init_db()
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == email)) is not None:
            sys.exit("Bu e-posta adresi zaten kayıtlı.")
        club = db.scalar(select(Club).where(Club.name == args.club.strip()))
        if club is None:
            club = Club(name=args.club.strip())
        db.add(ClubOrganizer(full_name=args.name.strip(), email=email,
                             password_hash=hash_password(password), club=club))
        db.commit()
    print(f"Organizatör oluşturuldu: {email} ({args.club.strip()})")


if __name__ == "__main__":
    main()
