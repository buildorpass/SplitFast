"""Expenses, nested under their group so membership authorises every route."""

from __future__ import annotations

from fastapi import APIRouter, Query, status

from app.api.deps import CurrentUser, DbSession, MemberGroup
from app.models import Expense
from app.schemas.expense import ExpenseCreate, ExpenseOut, ExpenseUpdate
from app.services import expenses as expense_service

router = APIRouter(prefix="/groups/{group_id}/expenses", tags=["expenses"])


@router.get("", response_model=list[ExpenseOut])
def list_expenses(
    group: MemberGroup,
    db: DbSession,
    limit: int = Query(default=200, ge=1, le=500),
) -> list[Expense]:
    return expense_service.list_expenses(db, group_id=group.id, limit=limit)


@router.post("", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreate, group: MemberGroup, user: CurrentUser, db: DbSession
) -> Expense:
    """The client sends its parsed result; the shares are recomputed here."""
    return expense_service.create_expense(
        db,
        group_id=group.id,
        title=payload.title,
        amount_paise=payload.amount_paise,
        paid_by=payload.paid_by,
        spent_at=payload.spent_at,
        created_by=user.id,
        mode=payload.split.mode,
        participant_ids=payload.split.participant_ids,
        exact_paise=payload.split.exact_paise,
        percent_by_user=payload.split.percent,
    )


@router.patch("/{expense_id}", response_model=ExpenseOut)
def update_expense(
    expense_id: int, payload: ExpenseUpdate, group: MemberGroup, db: DbSession
) -> Expense:
    split = payload.split
    return expense_service.update_expense(
        db,
        expense_id=expense_id,
        group_id=group.id,
        title=payload.title,
        amount_paise=payload.amount_paise,
        paid_by=payload.paid_by,
        spent_at=payload.spent_at,
        mode=split.mode if split else None,
        participant_ids=split.participant_ids if split else None,
        exact_paise=split.exact_paise if split else None,
        percent_by_user=split.percent if split else None,
    )


@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(expense_id: int, group: MemberGroup, db: DbSession) -> None:
    """Soft delete. deleted_at is set and balances recompute; nothing is removed."""
    expense_service.soft_delete_expense(db, expense_id=expense_id, group_id=group.id)
