"""Settlements and the balance read path."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.balances import net_balances, pairwise_debts
from app.domain.simplify import simplify
from app.domain.types import SettlementRecord, Transfer
from app.models import Settlement
from app.services.expenses import expense_records
from app.services.groups import member_ids


def settlement_records(db: Session, group_id: int) -> list[SettlementRecord]:
    return [
        SettlementRecord(
            from_user=row.from_user, to_user=row.to_user, amount_paise=row.amount_paise
        )
        for row in db.scalars(select(Settlement).where(Settlement.group_id == group_id))
    ]


def group_balances(db: Session, group_id: int) -> dict[int, int]:
    return net_balances(
        member_ids(db, group_id),
        expense_records(db, group_id),
        settlement_records(db, group_id),
    )


def net_balance_for(db: Session, group_id: int, user_id: int) -> int:
    return group_balances(db, group_id).get(user_id, 0)


def simplified_transfers(db: Session, group_id: int) -> list[Transfer]:
    return simplify(group_balances(db, group_id))


def raw_pairwise_transfers(db: Session, group_id: int) -> list[Transfer]:
    return pairwise_debts(expense_records(db, group_id), settlement_records(db, group_id))


def record_settlement(
    db: Session, *, group_id: int, from_user: int, to_user: int, amount_paise: int
) -> Settlement:
    settlement = Settlement(
        group_id=group_id,
        from_user=from_user,
        to_user=to_user,
        amount_paise=amount_paise,
    )
    db.add(settlement)
    db.commit()
    db.refresh(settlement)
    return settlement


def list_settlements(db: Session, group_id: int, limit: int = 200) -> list[Settlement]:
    return list(
        db.scalars(
            select(Settlement)
            .where(Settlement.group_id == group_id)
            .order_by(Settlement.settled_at.desc(), Settlement.id.desc())
            .limit(limit)
        )
    )
