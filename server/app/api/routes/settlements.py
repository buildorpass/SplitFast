"""Settlements: one tap on the settle screen posts here."""

from __future__ import annotations

from fastapi import APIRouter, status

from app.api.deps import DbSession, MemberGroup
from app.models import Settlement
from app.schemas.settlement import SettlementCreate, SettlementOut
from app.services import groups as group_service
from app.services import settlements as settlement_service

router = APIRouter(prefix="/groups/{group_id}/settlements", tags=["settlements"])


@router.get("", response_model=list[SettlementOut])
def list_settlements(group: MemberGroup, db: DbSession) -> list[Settlement]:
    return settlement_service.list_settlements(db, group.id)


@router.post("", response_model=SettlementOut, status_code=status.HTTP_201_CREATED)
def create_settlement(
    payload: SettlementCreate, group: MemberGroup, db: DbSession
) -> Settlement:
    group_service.assert_members(db, group.id, [payload.from_user, payload.to_user])
    return settlement_service.record_settlement(
        db,
        group_id=group.id,
        from_user=payload.from_user,
        to_user=payload.to_user,
        amount_paise=payload.amount_paise,
    )
