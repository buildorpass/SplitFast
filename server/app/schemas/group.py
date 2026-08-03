from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

from app.schemas.auth import MemberOut
from app.schemas.common import ApiModel, InviteCode


class GroupCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    emoji: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=16)] = (
        "\U0001f9fe"
    )


class GroupJoin(BaseModel):
    invite_code: InviteCode


class GroupOut(ApiModel):
    id: int
    name: str
    emoji: str
    invite_code: str
    currency: str
    created_by: int
    created_at: datetime
    members: list[MemberOut]
    # The signed-in user's net position, so the groups list needs one request.
    net_balance_paise: int
