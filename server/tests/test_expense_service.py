"""Expense writes against a real SQLite session.

The focus is the invariant the spec calls out: an expense and its splits commit
together or not at all, and they must reconcile exactly.
"""

from __future__ import annotations

from datetime import date

import pytest
from sqlalchemy import func, select

from app.domain.types import SplitError, SplitMode
from app.models import Expense, ExpenseSplit
from app.services import expenses as expense_service
from app.services.groups import NotAGroupMemberError

TODAY = date(2026, 8, 3)


@pytest.fixture
def trio(db, group, alice, make_user, add_member):
    rahul = make_user("Rahul Mehta")
    priya = make_user("Priya Nair")
    add_member(group, rahul)
    add_member(group, priya)
    return group, alice, rahul, priya


def _create(db, group, *, amount, payer, participants, title="Dinner", mode=SplitMode.EQUAL, **kw):
    return expense_service.create_expense(
        db,
        group_id=group.id,
        title=title,
        amount_paise=amount,
        paid_by=payer.id,
        spent_at=TODAY,
        created_by=payer.id,
        mode=mode,
        participant_ids=[p.id for p in participants],
        **kw,
    )


class TestCreateExpense:
    def test_writes_the_expense_and_its_splits(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=120_000, payer=alice, participants=[alice, rahul, priya])

        assert expense.id is not None
        assert expense.amount_paise == 120_000
        assert {s.user_id: s.share_paise for s in expense.splits} == {
            alice.id: 40_000,
            rahul.id: 40_000,
            priya.id: 40_000,
        }

    def test_splits_are_persisted_and_reconcile_in_the_database(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=100, payer=alice, participants=[alice, rahul, priya])

        stored = db.scalar(
            select(func.sum(ExpenseSplit.share_paise)).where(
                ExpenseSplit.expense_id == expense.id
            )
        )
        assert stored == expense.amount_paise == 100

    def test_remainder_goes_to_the_payer(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=100, payer=rahul, participants=[alice, rahul, priya])
        shares = {s.user_id: s.share_paise for s in expense.splits}
        assert shares[rahul.id] == 34
        assert sum(shares.values()) == 100

    def test_exact_split_is_stored_as_given(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(
            db,
            group,
            amount=1_000,
            payer=alice,
            participants=[alice, rahul],
            mode=SplitMode.EXACT,
            exact_paise={alice.id: 250, rahul.id: 750},
        )
        assert {s.user_id: s.share_paise for s in expense.splits} == {
            alice.id: 250,
            rahul.id: 750,
        }

    def test_exact_split_that_does_not_reconcile_is_rejected(self, db, trio):
        group, alice, rahul, priya = trio
        with pytest.raises(SplitError, match="shares total"):
            _create(
                db,
                group,
                amount=1_000,
                payer=alice,
                participants=[alice, rahul],
                mode=SplitMode.EXACT,
                exact_paise={alice.id: 250, rahul.id: 700},
            )

    def test_nothing_is_written_when_the_split_is_rejected(self, db, trio):
        group, alice, rahul, priya = trio
        with pytest.raises(SplitError):
            _create(
                db,
                group,
                amount=1_000,
                payer=alice,
                participants=[alice, rahul],
                mode=SplitMode.EXACT,
                exact_paise={alice.id: 1, rahul.id: 2},
            )

        # The whole transaction rolled back: no orphan expense, no orphan splits.
        assert db.scalar(select(func.count()).select_from(Expense)) == 0
        assert db.scalar(select(func.count()).select_from(ExpenseSplit)) == 0

    def test_percentage_split_reconciles(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(
            db,
            group,
            amount=1_000,
            payer=alice,
            participants=[alice, rahul, priya],
            mode=SplitMode.PERCENT,
            percent_by_user={alice.id: 33.33, rahul.id: 33.33, priya.id: 33.34},
        )
        assert sum(s.share_paise for s in expense.splits) == 1_000

    def test_a_payer_outside_the_group_is_rejected(self, db, trio, make_user):
        group, alice, rahul, priya = trio
        outsider = make_user("Outsider")
        with pytest.raises(NotAGroupMemberError):
            _create(db, group, amount=100, payer=outsider, participants=[alice])

    def test_a_participant_outside_the_group_is_rejected(self, db, trio, make_user):
        group, alice, rahul, priya = trio
        outsider = make_user("Outsider")
        with pytest.raises(NotAGroupMemberError):
            _create(db, group, amount=100, payer=alice, participants=[alice, outsider])

    def test_a_zero_amount_is_rejected(self, db, trio):
        group, alice, rahul, priya = trio
        with pytest.raises(SplitError, match="greater than zero"):
            _create(db, group, amount=0, payer=alice, participants=[alice])


class TestUpdateExpense:
    def test_retitles_without_touching_the_splits(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=300, payer=alice, participants=[alice, rahul, priya])
        before = {s.user_id: s.share_paise for s in expense.splits}

        updated = expense_service.update_expense(
            db, expense_id=expense.id, group_id=group.id, title="Late dinner"
        )
        assert updated.title == "Late dinner"
        assert {s.user_id: s.share_paise for s in updated.splits} == before

    def test_changing_the_amount_re_splits_an_equal_expense(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=300, payer=alice, participants=[alice, rahul, priya])

        updated = expense_service.update_expense(
            db, expense_id=expense.id, group_id=group.id, amount_paise=600
        )
        assert {s.share_paise for s in updated.splits} == {200}
        assert sum(s.share_paise for s in updated.splits) == 600

    def test_changing_the_amount_of_a_custom_split_needs_an_explicit_split(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(
            db,
            group,
            amount=1_000,
            payer=alice,
            participants=[alice, rahul],
            mode=SplitMode.EXACT,
            exact_paise={alice.id: 900, rahul.id: 100},
        )
        # Re-splitting equally here would silently discard shares someone chose.
        with pytest.raises(SplitError, match="custom split"):
            expense_service.update_expense(
                db, expense_id=expense.id, group_id=group.id, amount_paise=2_000
            )

    def test_an_explicit_split_replaces_the_participants(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=300, payer=alice, participants=[alice, rahul, priya])

        updated = expense_service.update_expense(
            db,
            expense_id=expense.id,
            group_id=group.id,
            mode=SplitMode.EQUAL,
            participant_ids=[alice.id, rahul.id],
        )
        assert {s.user_id for s in updated.splits} == {alice.id, rahul.id}
        assert sum(s.share_paise for s in updated.splits) == 300

    def test_old_split_rows_do_not_linger(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=300, payer=alice, participants=[alice, rahul, priya])
        expense_service.update_expense(
            db,
            expense_id=expense.id,
            group_id=group.id,
            mode=SplitMode.EQUAL,
            participant_ids=[alice.id],
        )
        rows = db.scalar(
            select(func.count()).select_from(ExpenseSplit).where(
                ExpenseSplit.expense_id == expense.id
            )
        )
        assert rows == 1

    def test_updating_a_missing_expense_raises(self, db, group):
        with pytest.raises(expense_service.ExpenseNotFoundError):
            expense_service.update_expense(db, expense_id=999, group_id=group.id, title="x")


class TestSoftDelete:
    def test_sets_deleted_at_and_keeps_the_row(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=300, payer=alice, participants=[alice, rahul, priya])

        deleted = expense_service.soft_delete_expense(
            db, expense_id=expense.id, group_id=group.id
        )
        assert deleted.deleted_at is not None
        # Still on disk, splits intact.
        assert db.scalar(select(func.count()).select_from(Expense)) == 1
        assert db.scalar(select(func.count()).select_from(ExpenseSplit)) == 3

    def test_drops_out_of_the_timeline(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=300, payer=alice, participants=[alice, rahul, priya])
        expense_service.soft_delete_expense(db, expense_id=expense.id, group_id=group.id)
        assert expense_service.list_expenses(db, group_id=group.id) == []

    def test_is_idempotent(self, db, trio):
        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=300, payer=alice, participants=[alice, rahul, priya])
        first = expense_service.soft_delete_expense(
            db, expense_id=expense.id, group_id=group.id
        )
        stamp = first.deleted_at
        again = expense_service.soft_delete_expense(
            db, expense_id=expense.id, group_id=group.id
        )
        assert again.deleted_at == stamp

    def test_a_group_cannot_delete_another_groups_expense(self, db, trio, make_user):
        group, alice, rahul, priya = trio
        from app.services import groups as group_service

        other = group_service.create_group(db, name="Other", emoji="\U0001f3e0", creator=alice)
        expense = _create(db, group, amount=300, payer=alice, participants=[alice])
        with pytest.raises(expense_service.ExpenseNotFoundError):
            expense_service.soft_delete_expense(
                db, expense_id=expense.id, group_id=other.id
            )


class TestDatabaseConstraints:
    def test_the_check_constraint_rejects_a_negative_share(self, db, trio):
        from sqlalchemy.exc import IntegrityError

        group, alice, rahul, priya = trio
        expense = _create(db, group, amount=300, payer=alice, participants=[alice])
        db.add(ExpenseSplit(expense_id=expense.id, user_id=rahul.id, share_paise=-1))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
