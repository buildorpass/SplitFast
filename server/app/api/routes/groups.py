"""Groups, membership and the balance read."""

from __future__ import annotations

from fastapi import APIRouter, status
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbSession, MemberGroup
from app.models import Group, User
from app.schemas.group import GroupCreate, GroupJoin, GroupOut
from app.schemas.settlement import BalanceOut, GroupBalancesOut, TransferOut
from app.services import groups as group_service
from app.services import settlements as settlement_service

router = APIRouter(prefix="/groups", tags=["groups"])


def _to_group_out(db: Session, group: Group, viewer: User, members: list[User]) -> GroupOut:
    return GroupOut(
        id=group.id,
        name=group.name,
        emoji=group.emoji,
        invite_code=group.invite_code,
        currency=group.currency,
        created_by=group.created_by,
        created_at=group.created_at,
        members=members,
        net_balance_paise=settlement_service.net_balance_for(db, group.id, viewer.id),
    )


@router.get("", response_model=list[GroupOut])
def list_groups(user: CurrentUser, db: DbSession) -> list[GroupOut]:
    groups = group_service.list_groups_for_user(db, user)
    members_by_group = group_service.members_by_group(db, [group.id for group in groups])
    return [
        _to_group_out(db, group, user, members_by_group.get(group.id, [])) for group in groups
    ]


@router.post("", response_model=GroupOut, status_code=status.HTTP_201_CREATED)
def create_group(payload: GroupCreate, user: CurrentUser, db: DbSession) -> GroupOut:
    group = group_service.create_group(
        db, name=payload.name, emoji=payload.emoji, creator=user
    )
    return _to_group_out(db, group, user, group_service.members(db, group.id))


@router.post("/join", response_model=GroupOut)
def join_group(payload: GroupJoin, user: CurrentUser, db: DbSession) -> GroupOut:
    group = group_service.join_by_invite_code(db, invite_code=payload.invite_code, user=user)
    return _to_group_out(db, group, user, group_service.members(db, group.id))


@router.get("/{group_id}", response_model=GroupOut)
def get_group(group: MemberGroup, user: CurrentUser, db: DbSession) -> GroupOut:
    return _to_group_out(db, group, user, group_service.members(db, group.id))


@router.get("/{group_id}/balances", response_model=GroupBalancesOut)
def get_balances(group: MemberGroup, db: DbSession) -> GroupBalancesOut:
    """Net per member, the simplified transfer set, and the raw pairwise view."""
    balances = settlement_service.group_balances(db, group.id)
    return GroupBalancesOut(
        net=[
            BalanceOut(user_id=user_id, net_paise=net)
            for user_id, net in sorted(balances.items())
        ],
        simplified=[
            TransferOut(
                from_user=transfer.from_user,
                to_user=transfer.to_user,
                amount_paise=transfer.amount_paise,
            )
            for transfer in settlement_service.simplified_transfers(db, group.id)
        ],
        pairwise=[
            TransferOut(
                from_user=transfer.from_user,
                to_user=transfer.to_user,
                amount_paise=transfer.amount_paise,
            )
            for transfer in settlement_service.raw_pairwise_transfers(db, group.id)
        ],
    )
