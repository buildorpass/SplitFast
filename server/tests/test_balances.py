"""Net and pairwise balance tests. No database."""

from __future__ import annotations

from app.domain.balances import net_balances, pairwise_debts
from app.domain.splits import equal_split
from app.domain.types import ExpenseRecord, SettlementRecord, Transfer


def expense(expense_id, amount, paid_by, shares):
    return ExpenseRecord(expense_id=expense_id, amount_paise=amount, paid_by=paid_by, shares=shares)


class TestNetBalances:
    def test_a_group_with_no_activity_is_all_zeroes(self):
        assert net_balances([1, 2, 3], [], []) == {1: 0, 2: 0, 3: 0}

    def test_payer_is_owed_everyone_elses_share(self):
        # Alice pays 300; each of three owes 100. Alice's own 100 is not a debt.
        balances = net_balances([1, 2, 3], [expense(1, 300, 1, {1: 100, 2: 100, 3: 100})], [])
        assert balances == {1: 200, 2: -100, 3: -100}

    def test_payer_who_is_not_a_participant_is_owed_the_whole_amount(self):
        balances = net_balances([1, 2, 3], [expense(1, 300, 1, {2: 150, 3: 150})], [])
        assert balances == {1: 300, 2: -150, 3: -150}

    def test_two_expenses_offset_each_other(self):
        balances = net_balances(
            [1, 2],
            [
                expense(1, 100, 1, {1: 50, 2: 50}),
                expense(2, 100, 2, {1: 50, 2: 50}),
            ],
            [],
        )
        assert balances == {1: 0, 2: 0}

    def test_paying_someone_moves_the_payer_up_and_the_receiver_down(self):
        # 2 hands 500 to 1 with nothing owed, so now 1 owes 2.
        balances = net_balances(
            [1, 2], [], [SettlementRecord(from_user=2, to_user=1, amount_paise=500)]
        )
        assert balances == {1: -500, 2: 500}

    def test_settling_a_debt_returns_both_sides_to_zero(self):
        balances = net_balances(
            [1, 2],
            [expense(1, 100, 1, {1: 50, 2: 50})],
            [SettlementRecord(from_user=2, to_user=1, amount_paise=50)],
        )
        assert balances == {1: 0, 2: 0}

    def test_a_departed_member_still_in_history_is_included(self):
        # User 3 is no longer a member but appears on an old expense. Including
        # them is what keeps the total at zero.
        balances = net_balances([1, 2], [expense(1, 300, 1, {1: 100, 2: 100, 3: 100})], [])
        assert balances == {1: 200, 2: -100, 3: -100}
        assert sum(balances.values()) == 0

    def test_balances_sum_to_zero_across_mixed_activity(self):
        expenses = [
            expense(1, 100_000, 1, equal_split(100_000, [1, 2, 3], payer_id=1)),
            expense(2, 45_001, 2, equal_split(45_001, [1, 2, 3], payer_id=2)),
            expense(3, 7, 3, equal_split(7, [1, 2, 3], payer_id=3)),
        ]
        settlements = [SettlementRecord(from_user=3, to_user=1, amount_paise=12_345)]
        assert sum(net_balances([1, 2, 3], expenses, settlements).values()) == 0


class TestPairwiseDebts:
    def test_reports_each_participant_owing_the_payer(self):
        transfers = pairwise_debts([expense(1, 300, 1, {1: 100, 2: 100, 3: 100})], [])
        assert transfers == [
            Transfer(from_user=2, to_user=1, amount_paise=100),
            Transfer(from_user=3, to_user=1, amount_paise=100),
        ]

    def test_nets_a_pair_in_both_directions(self):
        # 2 owes 1 for dinner, 1 owes 2 for the cab; only the difference remains.
        transfers = pairwise_debts(
            [
                expense(1, 200, 1, {1: 100, 2: 100}),
                expense(2, 60, 2, {1: 30, 2: 30}),
            ],
            [],
        )
        assert transfers == [Transfer(from_user=2, to_user=1, amount_paise=70)]

    def test_a_settlement_clears_the_pair(self):
        transfers = pairwise_debts(
            [expense(1, 200, 1, {1: 100, 2: 100})],
            [SettlementRecord(from_user=2, to_user=1, amount_paise=100)],
        )
        assert transfers == []

    def test_overpaying_a_settlement_flips_the_direction(self):
        transfers = pairwise_debts(
            [expense(1, 200, 1, {1: 100, 2: 100})],
            [SettlementRecord(from_user=2, to_user=1, amount_paise=150)],
        )
        assert transfers == [Transfer(from_user=1, to_user=2, amount_paise=50)]

    def test_payers_own_share_is_not_a_debt_to_themselves(self):
        transfers = pairwise_debts([expense(1, 100, 1, {1: 100})], [])
        assert transfers == []

    def test_largest_debt_is_listed_first(self):
        transfers = pairwise_debts([expense(1, 600, 1, {2: 100, 3: 500})], [])
        assert [t.amount_paise for t in transfers] == [500, 100]
