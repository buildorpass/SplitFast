from __future__ import annotations

from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.domain.types import SplitMode
from app.schemas.common import AmountPaise, ApiModel, Percent, SharePaise

ExpenseTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]


class SplitInput(BaseModel):
    """How to divide an expense.

    The client sends the result of its own parse; the server recomputes the
    shares from this and trusts nothing it was given.
    """

    mode: SplitMode = SplitMode.EQUAL
    participant_ids: Annotated[list[int], Field(min_length=1)]
    exact_paise: dict[int, SharePaise] | None = None
    percent: dict[int, Percent] | None = None

    @model_validator(mode="after")
    def _check_mode_matches_payload(self) -> SplitInput:
        if len(set(self.participant_ids)) != len(self.participant_ids):
            raise ValueError("participant_ids contains a duplicate")

        if self.mode is SplitMode.EXACT:
            if not self.exact_paise:
                raise ValueError("exact_paise is required when mode is 'exact'")
            if set(self.exact_paise) != set(self.participant_ids):
                raise ValueError("exact_paise must cover exactly the participants")
        if self.mode is SplitMode.PERCENT:
            if not self.percent:
                raise ValueError("percent is required when mode is 'percent'")
            if set(self.percent) != set(self.participant_ids):
                raise ValueError("percent must cover exactly the participants")
        return self


class ExpenseCreate(BaseModel):
    title: ExpenseTitle
    amount_paise: AmountPaise
    paid_by: int
    spent_at: date
    split: SplitInput


class ExpenseUpdate(BaseModel):
    """Every field optional; omitted fields keep their stored value."""

    title: ExpenseTitle | None = None
    amount_paise: AmountPaise | None = None
    paid_by: int | None = None
    spent_at: date | None = None
    split: SplitInput | None = None


class SplitOut(ApiModel):
    user_id: int
    share_paise: int


class ExpenseOut(ApiModel):
    id: int
    group_id: int
    title: str
    amount_paise: int
    paid_by: int
    spent_at: date
    created_by: int
    created_at: datetime
    splits: list[SplitOut]
