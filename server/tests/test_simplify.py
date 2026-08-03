"""Debt simplification tests. No database."""

from __future__ import annotations

import pytest

from app.domain.simplify import simplify
from app.domain.types import Transfer


class TestSimplify:
    def test_a_settled_group_needs_no_transfers(self):
        assert simplify({1: 0, 2: 0, 3: 0}) == []

    def test_one_debtor_one_creditor(self):
        assert simplify({1: 500, 2: -500}) == [Transfer(from_user=2, to_user=1, amount_paise=500)]

    def test_collapses_a_chain_into_a_single_payment(self):
        # 3 owes 2, 2 owes 1; the middle drops out and 3 pays 1 directly.
        assert simplify({1: 100, 2: 0, 3: -100}) == [
            Transfer(from_user=3, to_user=1, amount_paise=100)
        ]

    def test_splits_one_debtor_across_two_creditors(self):
        transfers = simplify({1: 300, 2: 200, 3: -500})
        assert transfers == [
            Transfer(from_user=3, to_user=1, amount_paise=300),
            Transfer(from_user=3, to_user=2, amount_paise=200),
        ]

    def test_matches_largest_against_largest(self):
        transfers = simplify({1: 1_000, 2: 100, 3: -900, 4: -200})
        # Largest debtor (3, owing 900) pays the largest creditor (1) first.
        assert transfers[0] == Transfer(from_user=3, to_user=1, amount_paise=900)
        assert sum(t.amount_paise for t in transfers) == 1_100

    def test_never_exceeds_n_minus_one_transfers(self):
        balances = {1: 500, 2: 300, 3: 100, 4: -400, 5: -250, 6: -250}
        transfers = simplify(balances)
        assert len(transfers) <= len(balances) - 1

    def test_transfers_settle_the_group_exactly(self):
        balances = {1: 731, 2: -219, 3: 88, 4: -600}
        transfers = simplify(balances)
        after = dict(balances)
        for transfer in transfers:
            after[transfer.from_user] += transfer.amount_paise
            after[transfer.to_user] -= transfer.amount_paise
        assert all(value == 0 for value in after.values())

    def test_every_transfer_is_positive(self):
        for transfer in simplify({1: 7, 2: -3, 3: -4}):
            assert transfer.amount_paise > 0
            assert transfer.from_user != transfer.to_user

    def test_output_is_stable_for_the_same_input(self):
        balances = {5: 400, 1: 400, 9: -800}
        assert simplify(balances) == simplify(dict(reversed(list(balances.items()))))

    def test_refuses_balances_that_do_not_sum_to_zero(self):
        with pytest.raises(ValueError, match="must sum to zero"):
            simplify({1: 100, 2: -50})
