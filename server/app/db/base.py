"""Declarative base and the shared timestamp default.

Models import from here, and Alembic imports this module (plus app.models) to
discover metadata for autogenerate.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import DeclarativeBase


def utcnow() -> datetime:
    """Naive UTC. SQLite has no tz-aware storage, so keep one convention."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass
