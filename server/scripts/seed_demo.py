"""Populate the database with a small demo group for local exploration.

Idempotent: if the demo users already exist, prints credentials and exits.
Run from the repo root: npm run seed   (or: make seed)
"""

from __future__ import annotations

import sys
from datetime import date, timedelta
from pathlib import Path

# seed_demo.py lives in server/scripts; put server/ on sys.path when invoked
# directly rather than as a module.
SERVER_ROOT = Path(__file__).resolve().parents[1]
if str(SERVER_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVER_ROOT))

from sqlalchemy import select

from app.db.session import SessionLocal
from app.domain.types import SplitMode
from app.models import Expense, Group, User
from app.services import expenses as expense_service
from app.services import groups as group_service
from app.services import users as user_service

DEMO_PASSWORD = "demo1234"
DEMO_DOMAIN = "demo.splitfast"

USERS = (
    ("alice", "Alice Kapoor"),
    ("rahul", "Rahul Mehta"),
    ("priya", "Priya Nair"),
)

GROUP_NAME = "Goa Trip"
GROUP_EMOJI = "\U0001f334"


def _email(slug: str) -> str:
    return f"{slug}@{DEMO_DOMAIN}"


def _get_or_create_user(db, slug: str, display_name: str) -> User:
    email = _email(slug)
    existing = user_service.get_by_email(db, email)
    if existing is not None:
        return existing
    return user_service.create_user(db, email, DEMO_PASSWORD, display_name)


def _find_demo_group(db) -> Group | None:
    return db.scalar(select(Group).where(Group.name == GROUP_NAME).order_by(Group.id))


def _seed_expenses(db, group_id: int, alice: User, rahul: User, priya: User) -> int:
    """Skip if this group already has live expenses."""
    existing = db.scalar(
        select(Expense.id)
        .where(Expense.group_id == group_id, Expense.deleted_at.is_(None))
        .limit(1)
    )
    if existing is not None:
        return 0

    today = date.today()
    all_three = [alice.id, rahul.id, priya.id]

    scenarios = [
        dict(
            title="Dinner at Fisherman's",
            amount_paise=120_000,
            paid_by=alice.id,
            spent_at=today - timedelta(days=4),
            participant_ids=all_three,
        ),
        dict(
            title="Airport cab",
            amount_paise=40_000,
            paid_by=alice.id,
            spent_at=today - timedelta(days=4),
            participant_ids=all_three,
        ),
        dict(
            title="Beach shack lunch",
            amount_paise=85_000,
            paid_by=rahul.id,
            spent_at=today - timedelta(days=2),
            participant_ids=all_three,
        ),
        dict(
            title="Scooter rental",
            amount_paise=65_000,
            paid_by=priya.id,
            spent_at=today - timedelta(days=1),
            participant_ids=all_three,
        ),
        dict(
            title="Sunset cruise",
            amount_paise=240_000,
            paid_by=rahul.id,
            spent_at=today - timedelta(days=3),
            participant_ids=all_three,
        ),
        dict(
            title="Grocery run",
            amount_paise=32_000,
            paid_by=alice.id,
            spent_at=today,
            participant_ids=[alice.id, rahul.id],
        ),
    ]

    for item in scenarios:
        expense_service.create_expense(
            db,
            group_id=group_id,
            title=item["title"],
            amount_paise=item["amount_paise"],
            paid_by=item["paid_by"],
            spent_at=item["spent_at"],
            created_by=item["paid_by"],
            mode=SplitMode.EQUAL,
            participant_ids=item["participant_ids"],
        )

    return len(scenarios)


def _safe_print(text: str) -> None:
    """Windows consoles often use cp1252; never crash on emoji."""
    encoding = getattr(sys.stdout, "encoding", None) or "utf-8"
    try:
        print(text)
    except UnicodeEncodeError:
        print(text.encode(encoding, errors="replace").decode(encoding))


def main() -> None:
    db = SessionLocal()
    try:
        alice = _get_or_create_user(db, *USERS[0])
        rahul = _get_or_create_user(db, *USERS[1])
        priya = _get_or_create_user(db, *USERS[2])

        group = _find_demo_group(db)
        if group is None:
            group = group_service.create_group(
                db, name=GROUP_NAME, emoji=GROUP_EMOJI, creator=alice
            )
            group_service.join_by_invite_code(db, invite_code=group.invite_code, user=rahul)
            group_service.join_by_invite_code(db, invite_code=group.invite_code, user=priya)
            created_group = True
        else:
            created_group = False
            for member in (rahul, priya):
                try:
                    group_service.join_by_invite_code(
                        db, invite_code=group.invite_code, user=member
                    )
                except group_service.AlreadyMemberError:
                    pass

        added = _seed_expenses(db, group.id, alice, rahul, priya)

        _safe_print("")
        _safe_print("SplitFast demo data")
        _safe_print("===================")
        if created_group:
            _safe_print(f"Created group  {GROUP_EMOJI}  {GROUP_NAME}")
        else:
            _safe_print(f"Using group    {group.emoji}  {GROUP_NAME}")
        _safe_print(f"Invite code    {group.invite_code}")
        _safe_print("")
        _safe_print("Sign in as any of these (password for all: demo1234)")
        for slug, name in USERS:
            _safe_print(f"  {_email(slug):28}  {name}")
        _safe_print("")
        if added:
            _safe_print(
                f"Added {added} expenses. Balances are unsettled - open Settle up to try it."
            )
        else:
            _safe_print("Expenses were already present; nothing new was added.")
        _safe_print("")
        _safe_print("Start the app: npm run dev")
        _safe_print("Then sign in and open Groups -> Goa Trip.")
        _safe_print("")
    finally:
        db.close()


if __name__ == "__main__":
    main()
