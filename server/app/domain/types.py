"""Plain data the domain math operates on.

Nothing here imports SQLAlchemy. Services map ORM rows onto these so the math
stays testable without a database.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum


class SplitMode(str, Enum):
    EQUAL = "equal"
    EXACT = "exact"
    PERCENT = "percent"


class SplitError(ValueError):
    """Raised when a requested split cannot reconcile to the total.

    The API layer turns this into HTTP 422; the domain never imports FastAPI.
    """


@dataclass(frozen=True, slots=True)
class ExpenseRecord:
    """One expense plus its shares, as the balance math needs it."""

    expense_id: int
    amount_paise: int
    paid_by: int
    shares: dict[int, int] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class SettlementRecord:
    from_user: int
    to_user: int
    amount_paise: int


@dataclass(frozen=True, slots=True)
class Transfer:
    """A suggested payment: from_user pays to_user."""

    from_user: int
    to_user: int
    amount_paise: int
