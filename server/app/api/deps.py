"""Request-scoped dependencies.

Every route that needs a signed-in user or group authorisation takes one of
these. No handler reads a cookie, decodes a token, or checks membership itself.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import TokenError, user_id_from_token
from app.db.session import get_db
from app.models import Group, GroupMember, User

DbSession = Annotated[Session, Depends(get_db)]

_UNAUTHENTICATED = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Sign in to continue",
)


def get_current_user(request: Request, db: DbSession) -> User:
    """Resolve the session cookie to a user, or 401."""
    token = request.cookies.get(settings.cookie_name)
    if not token:
        raise _UNAUTHENTICATED

    try:
        user_id = user_id_from_token(token)
    except TokenError as exc:
        raise _UNAUTHENTICATED from exc

    user = db.get(User, user_id)
    if user is None:
        # Valid signature, but the account is gone. Treat as signed out.
        raise _UNAUTHENTICATED
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_group_member(group_id: int, user: CurrentUser, db: DbSession) -> Group:
    """Load a group the caller belongs to, or 404.

    Non-members get 404 rather than 403 so group existence is not probeable by
    someone with a valid session and a guessed id.
    """
    group = db.get(Group, group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group_id, GroupMember.user_id == user.id
        )
    )
    if membership is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    return group


MemberGroup = Annotated[Group, Depends(require_group_member)]
