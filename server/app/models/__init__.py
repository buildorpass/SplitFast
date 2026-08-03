"""Importing this package registers every table on Base.metadata."""

from app.db.base import Base
from app.models.expense import Expense, ExpenseSplit
from app.models.group import Group, GroupMember
from app.models.settlement import Settlement
from app.models.user import User

__all__ = [
    "Base",
    "Expense",
    "ExpenseSplit",
    "Group",
    "GroupMember",
    "Settlement",
    "User",
]
