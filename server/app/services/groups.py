"""Group creation, joining and membership reads."""

from __future__ import annotations

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import generate_invite_code
from app.models import Group, GroupMember, User


class InviteCodeNotFoundError(Exception):
    pass


class AlreadyMemberError(Exception):
    pass


class NotAGroupMemberError(Exception):
    """A payer, participant or settlement party who is not in the group."""


def assert_members(db: Session, group_id: int, user_ids: Sequence[int]) -> None:
    """Refuse to involve anyone who does not belong to the group."""
    wanted = set(user_ids)
    if not wanted:
        return
    present = set(
        db.scalars(
            select(GroupMember.user_id).where(
                GroupMember.group_id == group_id, GroupMember.user_id.in_(wanted)
            )
        )
    )
    missing = sorted(wanted - present)
    if missing:
        raise NotAGroupMemberError(f"users not in this group: {missing}")


def create_group(db: Session, *, name: str, emoji: str, creator: User) -> Group:
    """Create the group and add the creator as its first member.

    One transaction: a group with no members would be unreachable.
    """
    for _ in range(5):
        group = Group(
            name=name,
            emoji=emoji,
            invite_code=generate_invite_code(),
            created_by=creator.id,
        )
        db.add(group)
        try:
            db.flush()
        except IntegrityError:
            # Invite code collision. Roll back and draw another.
            db.rollback()
            continue

        db.add(GroupMember(group_id=group.id, user_id=creator.id))
        db.commit()
        db.refresh(group)
        return group

    raise RuntimeError("could not allocate a unique invite code")


def join_by_invite_code(db: Session, *, invite_code: str, user: User) -> Group:
    group = db.scalar(select(Group).where(Group.invite_code == invite_code.upper()))
    if group is None:
        raise InviteCodeNotFoundError(invite_code)

    already = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id, GroupMember.user_id == user.id
        )
    )
    if already is not None:
        raise AlreadyMemberError(group.id)

    db.add(GroupMember(group_id=group.id, user_id=user.id))
    db.commit()
    db.refresh(group)
    return group


def list_groups_for_user(db: Session, user: User) -> list[Group]:
    return list(
        db.scalars(
            select(Group)
            .join(GroupMember, GroupMember.group_id == Group.id)
            .where(GroupMember.user_id == user.id)
            .order_by(Group.created_at.desc(), Group.id.desc())
        )
    )


def member_ids(db: Session, group_id: int) -> list[int]:
    return list(
        db.scalars(
            select(GroupMember.user_id)
            .where(GroupMember.group_id == group_id)
            .order_by(GroupMember.user_id)
        )
    )


def members(db: Session, group_id: int) -> list[User]:
    return list(
        db.scalars(
            select(User)
            .join(GroupMember, GroupMember.user_id == User.id)
            .where(GroupMember.group_id == group_id)
            .order_by(User.id)
        )
    )


def members_by_group(db: Session, group_ids: list[int]) -> dict[int, list[User]]:
    """One query for many groups, so the groups list avoids N+1."""
    if not group_ids:
        return {}
    rows = db.execute(
        select(GroupMember.group_id, User)
        .join(User, User.id == GroupMember.user_id)
        .where(GroupMember.group_id.in_(group_ids))
        .order_by(GroupMember.group_id, User.id)
    ).all()
    grouped: dict[int, list[User]] = {group_id: [] for group_id in group_ids}
    for group_id, user in rows:
        grouped[group_id].append(user)
    return grouped
