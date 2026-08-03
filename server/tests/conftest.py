"""Database fixtures.

Each test gets a fresh file-backed SQLite database. A file rather than
:memory: so the same PRAGMA and CHECK behaviour as production applies, and so
more than one connection can see the same data.

httpx is not an approved dependency, so there is no TestClient here. Tests call
services and dependencies directly.
"""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.models import Base, Group, GroupMember, User
from app.services import groups as group_service
from app.services import users as user_service


@pytest.fixture
def db(tmp_path) -> Iterator[Session]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'test.db'}",
        future=True,
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)
    session = factory()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture
def make_user(db: Session):
    counter = {"n": 0}

    def _make(display_name: str = "Member", password: str = "correct-horse-1") -> User:
        counter["n"] += 1
        return user_service.create_user(
            db,
            email=f"user{counter['n']}@example.com",
            password=password,
            display_name=display_name,
        )

    return _make


@pytest.fixture
def alice(make_user) -> User:
    return make_user("Alice Kapoor")


@pytest.fixture
def group(db: Session, alice: User) -> Group:
    return group_service.create_group(db, name="Goa Trip", emoji="\U0001f334", creator=alice)


@pytest.fixture
def add_member(db: Session):
    def _add(group: Group, user: User) -> None:
        db.add(GroupMember(group_id=group.id, user_id=user.id))
        db.commit()

    return _add
