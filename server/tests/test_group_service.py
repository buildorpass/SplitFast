"""Groups, invites, and balances read end to end through the ORM."""

from __future__ import annotations

from datetime import date

import pytest

from app.domain.types import SplitMode
from app.services import expenses as expense_service
from app.services import groups as group_service
from app.services import settlements as settlement_service

TODAY = date(2026, 8, 3)


class TestCreateGroup:
    def test_creator_becomes_the_first_member(self, db, alice):
        group = group_service.create_group(db, name="Flat 4B", emoji="\U0001f3e0", creator=alice)
        assert group_service.member_ids(db, group.id) == [alice.id]

    def test_gets_a_shareable_invite_code(self, db, alice):
        group = group_service.create_group(db, name="Flat 4B", emoji="\U0001f3e0", creator=alice)
        assert len(group.invite_code) == 6
        assert group.invite_code.isupper()

    def test_defaults_to_rupees(self, db, alice):
        group = group_service.create_group(db, name="Flat 4B", emoji="\U0001f3e0", creator=alice)
        assert group.currency == "INR"


class TestJoinGroup:
    def test_adds_the_user(self, db, group, make_user):
        joiner = make_user("Joiner")
        group_service.join_by_invite_code(db, invite_code=group.invite_code, user=joiner)
        assert joiner.id in group_service.member_ids(db, group.id)

    def test_invite_codes_are_case_insensitive(self, db, group, make_user):
        joiner = make_user("Joiner")
        joined = group_service.join_by_invite_code(
            db, invite_code=group.invite_code.lower(), user=joiner
        )
        assert joined.id == group.id

    def test_an_unknown_code_is_rejected(self, db, make_user):
        with pytest.raises(group_service.InviteCodeNotFoundError):
            group_service.join_by_invite_code(
                db, invite_code="ZZZZZZ", user=make_user("Joiner")
            )

    def test_joining_twice_is_rejected(self, db, group, alice):
        with pytest.raises(group_service.AlreadyMemberError):
            group_service.join_by_invite_code(db, invite_code=group.invite_code, user=alice)


class TestListGroups:
    def test_only_returns_groups_the_user_belongs_to(self, db, alice, make_user):
        mine = group_service.create_group(db, name="Mine", emoji="\U0001f3e0", creator=alice)
        stranger = make_user("Stranger")
        group_service.create_group(db, name="Theirs", emoji="\U0001f3e0", creator=stranger)

        assert [g.id for g in group_service.list_groups_for_user(db, alice)] == [mine.id]

    def test_members_are_fetched_in_one_query_for_many_groups(self, db, alice, make_user):
        first = group_service.create_group(db, name="One", emoji="\U0001f3e0", creator=alice)
        second = group_service.create_group(db, name="Two", emoji="\U0001f3e0", creator=alice)
        friend = make_user("Friend")
        group_service.join_by_invite_code(db, invite_code=second.invite_code, user=friend)

        grouped = group_service.members_by_group(db, [first.id, second.id])
        assert [u.id for u in grouped[first.id]] == [alice.id]
        assert sorted(u.id for u in grouped[second.id]) == sorted([alice.id, friend.id])


class TestBalancesThroughTheOrm:
    @pytest.fixture
    def trio(self, db, group, alice, make_user, add_member):
        rahul = make_user("Rahul Mehta")
        priya = make_user("Priya Nair")
        add_member(group, rahul)
        add_member(group, priya)
        return group, alice, rahul, priya

    def _dinner(self, db, group, payer, members, amount=120_000):
        return expense_service.create_expense(
            db,
            group_id=group.id,
            title="Dinner",
            amount_paise=amount,
            paid_by=payer.id,
            spent_at=TODAY,
            created_by=payer.id,
            mode=SplitMode.EQUAL,
            participant_ids=[m.id for m in members],
        )

    def test_an_empty_group_is_all_zeroes(self, db, trio):
        group, alice, rahul, priya = trio
        assert settlement_service.group_balances(db, group.id) == {
            alice.id: 0,
            rahul.id: 0,
            priya.id: 0,
        }

    def test_the_payer_is_owed_the_others_shares(self, db, trio):
        group, alice, rahul, priya = trio
        self._dinner(db, group, alice, [alice, rahul, priya])
        balances = settlement_service.group_balances(db, group.id)
        assert balances[alice.id] == 80_000
        assert balances[rahul.id] == -40_000
        assert balances[priya.id] == -40_000
        assert sum(balances.values()) == 0

    def test_deleting_an_expense_recomputes_balances(self, db, trio):
        group, alice, rahul, priya = trio
        expense = self._dinner(db, group, alice, [alice, rahul, priya])
        expense_service.soft_delete_expense(db, expense_id=expense.id, group_id=group.id)

        assert settlement_service.group_balances(db, group.id) == {
            alice.id: 0,
            rahul.id: 0,
            priya.id: 0,
        }

    def test_recording_the_suggested_transfers_settles_the_group(self, db, trio):
        group, alice, rahul, priya = trio
        self._dinner(db, group, alice, [alice, rahul, priya])

        for transfer in settlement_service.simplified_transfers(db, group.id):
            settlement_service.record_settlement(
                db,
                group_id=group.id,
                from_user=transfer.from_user,
                to_user=transfer.to_user,
                amount_paise=transfer.amount_paise,
            )

        assert set(settlement_service.group_balances(db, group.id).values()) == {0}
        assert settlement_service.simplified_transfers(db, group.id) == []

    def test_simplified_beats_pairwise_on_transfer_count(self, db, trio):
        group, alice, rahul, priya = trio
        # A circular set of debts: each person pays for the others in turn.
        self._dinner(db, group, alice, [alice, rahul, priya], amount=30_000)
        self._dinner(db, group, rahul, [alice, rahul, priya], amount=30_000)
        self._dinner(db, group, priya, [alice, rahul, priya], amount=30_000)

        assert settlement_service.simplified_transfers(db, group.id) == []
        assert settlement_service.raw_pairwise_transfers(db, group.id) == []

    def test_net_balance_for_a_single_user(self, db, trio):
        group, alice, rahul, priya = trio
        self._dinner(db, group, alice, [alice, rahul, priya])
        assert settlement_service.net_balance_for(db, group.id, rahul.id) == -40_000

    def test_balances_ignore_other_groups(self, db, trio):
        group, alice, rahul, priya = trio
        other = group_service.create_group(db, name="Other", emoji="\U0001f3e0", creator=alice)
        self._dinner(db, group, alice, [alice, rahul, priya])
        assert settlement_service.group_balances(db, other.id) == {alice.id: 0}
