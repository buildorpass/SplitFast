"""User creation and sign-in. Owns the uniqueness race on email."""

from __future__ import annotations

from functools import lru_cache

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password, pick_avatar_color, verify_password
from app.models import User


class EmailTakenError(Exception):
    pass


class InvalidCredentialsError(Exception):
    pass


def get_by_email(db: Session, email: str) -> User | None:
    # Emails are stored lowercased by the schema, but compare case-insensitively
    # so rows created before that still match.
    return db.scalar(select(User).where(func.lower(User.email) == email.lower()))


def create_user(db: Session, email: str, password: str, display_name: str) -> User:
    user = User(
        email=email.lower(),
        password_hash=hash_password(password),
        display_name=display_name,
        avatar_color=pick_avatar_color(email.lower()),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        # Two signups for the same address at once: the unique index decides.
        db.rollback()
        raise EmailTakenError(email) from exc
    db.refresh(user)
    return user


@lru_cache(maxsize=1)
def _decoy_hash() -> str:
    """Hashed once so an unknown email costs the same as a wrong password.

    Without this, "no such user" returns before bcrypt runs and the response
    time tells an attacker which addresses have accounts.
    """
    return hash_password("decoy-password-for-constant-time-login")


def authenticate(db: Session, email: str, password: str) -> User:
    user = get_by_email(db, email)
    if user is None:
        verify_password(password, _decoy_hash())
        raise InvalidCredentialsError
    if not verify_password(password, user.password_hash):
        # One error for both cases so the response cannot enumerate accounts.
        raise InvalidCredentialsError
    return user
