"""Pure split math. Nothing in this package may import SQLAlchemy or FastAPI."""

from app.domain.balances import net_balances, pairwise_debts
from app.domain.simplify import simplify
from app.domain.splits import (
    compute_shares,
    distribution_order,
    equal_split,
    split_exact,
    split_percent,
)
from app.domain.types import (
    ExpenseRecord,
    SettlementRecord,
    SplitError,
    SplitMode,
    Transfer,
)

__all__ = [
    "ExpenseRecord",
    "SettlementRecord",
    "SplitError",
    "SplitMode",
    "Transfer",
    "compute_shares",
    "distribution_order",
    "equal_split",
    "net_balances",
    "pairwise_debts",
    "simplify",
    "split_exact",
    "split_percent",
]
