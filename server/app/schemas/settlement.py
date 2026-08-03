from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, model_validator

from app.schemas.common import AmountPaise, ApiModel


class SettlementCreate(BaseModel):
    from_user: int
    to_user: int
    amount_paise: AmountPaise

    @model_validator(mode="after")
    def _distinct_parties(self) -> SettlementCreate:
        if self.from_user == self.to_user:
            raise ValueError("a settlement needs two different people")
        return self


class SettlementOut(ApiModel):
    id: int
    group_id: int
    from_user: int
    to_user: int
    amount_paise: int
    settled_at: datetime


class BalanceOut(BaseModel):
    user_id: int
    # Positive means the group owes this user; negative means they owe it.
    net_paise: int


class TransferOut(BaseModel):
    from_user: int
    to_user: int
    amount_paise: int


class GroupBalancesOut(BaseModel):
    net: list[BalanceOut]
    # What the settle screen shows by default.
    simplified: list[TransferOut]
    # Behind the toggle: every debt as it was actually incurred.
    pairwise: list[TransferOut]
