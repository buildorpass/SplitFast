from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel

from app.schemas.common import ApiModel, DisplayName, Email, Password


class SignupRequest(BaseModel):
    email: Email
    password: Password
    display_name: DisplayName


class LoginRequest(BaseModel):
    email: Email
    password: Password


class UserOut(ApiModel):
    id: int
    email: str
    display_name: str
    avatar_color: str
    created_at: datetime


class MemberOut(ApiModel):
    """A co-member as everyone else sees them. Email is not exposed."""

    id: int
    display_name: str
    avatar_color: str
