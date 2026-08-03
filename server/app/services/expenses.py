"""Expense writes.

The point of this module: an expense and its splits are written in one
transaction, and that transaction refuses to commit unless
SUM(expense_splits.share_paise) equals expenses.amount_paise exactly. The check
reads the aggregate back through the session so it validates what will actually
be stored rather than what was computed in memory.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.base import utcnow
from app.domain.splits import compute_shares, equal_split
from app.domain.types import ExpenseRecord, SplitError, SplitMode
from app.models import Expense, ExpenseSplit
from app.services.groups import assert_members


class ExpenseNotFoundError(Exception):
    pass


def _replace_splits(db: Session, expense: Expense, shares: Mapping[int, int]) -> None:
    expense.splits = [
        ExpenseSplit(user_id=user_id, share_paise=share)
        for user_id, share in sorted(shares.items())
    ]


def _assert_splits_reconcile(db: Session, expense: Expense) -> None:
    """Read the stored total back and compare it to the expense amount.

    SQLite cannot express this as a CHECK because it spans rows, so this is the
    enforcement point. Callers turn SplitError into HTTP 422.
    """
    db.flush()
    total = db.scalar(
        select(func.coalesce(func.sum(ExpenseSplit.share_paise), 0)).where(
            ExpenseSplit.expense_id == expense.id
        )
    )
    if total != expense.amount_paise:
        raise SplitError(
            f"splits total {total} paise but the expense is {expense.amount_paise} paise"
        )


def create_expense(
    db: Session,
    *,
    group_id: int,
    title: str,
    amount_paise: int,
    paid_by: int,
    spent_at: date,
    created_by: int,
    mode: SplitMode,
    participant_ids: Sequence[int],
    exact_paise: Mapping[int, int] | None = None,
    percent_by_user: Mapping[int, float] | None = None,
) -> Expense:
    assert_members(db, group_id, [paid_by, *participant_ids])

    shares = compute_shares(
        mode,
        amount_paise,
        list(participant_ids),
        payer_id=paid_by,
        exact_paise=exact_paise,
        percent_by_user=percent_by_user,
    )

    expense = Expense(
        group_id=group_id,
        title=title,
        amount_paise=amount_paise,
        paid_by=paid_by,
        spent_at=spent_at,
        created_by=created_by,
    )
    db.add(expense)
    db.flush()
    _replace_splits(db, expense, shares)

    try:
        _assert_splits_reconcile(db, expense)
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(expense)
    return expense


def _was_split_equally(expense: Expense) -> bool:
    """Could the stored shares have come from an equal split?

    Used to decide whether an amount-only edit may re-split by itself.
    """
    participants = [split.user_id for split in expense.splits]
    if not participants:
        return False
    expected = equal_split(expense.amount_paise, participants, payer_id=expense.paid_by)
    return {split.user_id: split.share_paise for split in expense.splits} == expected


def update_expense(
    db: Session,
    *,
    expense_id: int,
    group_id: int,
    title: str | None = None,
    amount_paise: int | None = None,
    paid_by: int | None = None,
    spent_at: date | None = None,
    mode: SplitMode | None = None,
    participant_ids: Sequence[int] | None = None,
    exact_paise: Mapping[int, int] | None = None,
    percent_by_user: Mapping[int, float] | None = None,
) -> Expense:
    expense = get_expense(db, expense_id=expense_id, group_id=group_id)

    split_given = participant_ids is not None
    amount_changed = amount_paise is not None and amount_paise != expense.amount_paise
    payer_changed = paid_by is not None and paid_by != expense.paid_by
    was_equal = _was_split_equally(expense)

    if not split_given and (amount_changed or payer_changed) and not was_equal:
        # Re-splitting a custom division on the server would quietly discard the
        # shares someone chose by hand.
        raise SplitError(
            "this expense has a custom split; send the split explicitly to change "
            "the amount or the payer"
        )

    if title is not None:
        expense.title = title
    if spent_at is not None:
        expense.spent_at = spent_at
    if amount_paise is not None:
        expense.amount_paise = amount_paise
    if paid_by is not None:
        expense.paid_by = paid_by

    if split_given:
        assert participant_ids is not None
        assert_members(db, group_id, [expense.paid_by, *participant_ids])
        shares = compute_shares(
            mode or SplitMode.EQUAL,
            expense.amount_paise,
            list(participant_ids),
            payer_id=expense.paid_by,
            exact_paise=exact_paise,
            percent_by_user=percent_by_user,
        )
        _replace_splits(db, expense, shares)
    elif amount_changed or payer_changed:
        assert_members(db, group_id, [expense.paid_by])
        participants = [split.user_id for split in expense.splits]
        _replace_splits(
            db,
            expense,
            equal_split(expense.amount_paise, participants, payer_id=expense.paid_by),
        )

    try:
        _assert_splits_reconcile(db, expense)
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(expense)
    return expense


def soft_delete_expense(db: Session, *, expense_id: int, group_id: int) -> Expense:
    """Set deleted_at. Nothing is ever hard deleted, so balances recompute.

    Idempotent: an optimistic client that retries gets the same answer.
    """
    expense = db.scalar(
        select(Expense).where(Expense.id == expense_id, Expense.group_id == group_id)
    )
    if expense is None:
        raise ExpenseNotFoundError(expense_id)
    if expense.deleted_at is None:
        expense.deleted_at = utcnow()
        db.commit()
        db.refresh(expense)
    return expense


def get_expense(db: Session, *, expense_id: int, group_id: int) -> Expense:
    expense = db.scalar(
        select(Expense).where(
            Expense.id == expense_id,
            Expense.group_id == group_id,
            Expense.deleted_at.is_(None),
        )
    )
    if expense is None:
        raise ExpenseNotFoundError(expense_id)
    return expense


def list_expenses(db: Session, *, group_id: int, limit: int = 200) -> list[Expense]:
    """Newest first. This is the group timeline."""
    return list(
        db.scalars(
            select(Expense)
            .where(Expense.group_id == group_id, Expense.deleted_at.is_(None))
            .order_by(Expense.spent_at.desc(), Expense.id.desc())
            .limit(limit)
        )
    )


def expense_records(db: Session, group_id: int) -> list[ExpenseRecord]:
    """Live expenses as the pure balance math wants them."""
    return [
        ExpenseRecord(
            expense_id=expense.id,
            amount_paise=expense.amount_paise,
            paid_by=expense.paid_by,
            shares={split.user_id: split.share_paise for split in expense.splits},
        )
        for expense in db.scalars(
            select(Expense).where(Expense.group_id == group_id, Expense.deleted_at.is_(None))
        )
    ]
