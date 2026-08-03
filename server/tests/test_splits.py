"""Split math tests. No database, no fixtures, just arithmetic."""

from __future__ import annotations

import pytest

from app.domain.splits import (
    compute_shares,
    distribution_order,
    equal_split,
    split_exact,
    split_percent,
)
from app.domain.types import SplitError, SplitMode


class TestEqualSplit:
    def test_divides_evenly_when_there_is_no_remainder(self):
        assert equal_split(120_000, [1, 2, 3], payer_id=1) == {1: 40_000, 2: 40_000, 3: 40_000}

    def test_remainder_goes_to_the_payer_first(self):
        # 100 paise across 3 people: 34 + 33 + 33.
        assert equal_split(100, [1, 2, 3], payer_id=2) == {2: 34, 1: 33, 3: 33}

    def test_remainder_spills_to_others_ascending_by_user_id(self):
        # 10 paise across 4 people: two get 3, two get 2. Payer 9 is first,
        # then the lowest remaining id.
        shares = equal_split(10, [9, 4, 7, 2], payer_id=9)
        assert shares == {9: 3, 2: 3, 4: 2, 7: 2}

    def test_payer_ordering_ignores_input_order(self):
        assert equal_split(100, [5, 3, 9], payer_id=9) == {9: 34, 3: 33, 5: 33}

    def test_payer_excluded_from_participants_starts_at_lowest_user_id(self):
        # Documented behaviour: with no payer among the participants there is
        # nobody to favour, so the extra paisa goes to the lowest id.
        assert equal_split(5, [7, 2], payer_id=9) == {2: 3, 7: 2}

    def test_single_participant_absorbs_everything(self):
        assert equal_split(12_345, [4], payer_id=4) == {4: 12_345}

    @pytest.mark.parametrize("amount", [1, 2, 99, 100, 101, 999_999, 1_000_000])
    @pytest.mark.parametrize("count", [1, 2, 3, 4, 7, 13])
    def test_always_reconciles_to_the_total(self, amount, count):
        participants = list(range(1, count + 1))
        shares = equal_split(amount, participants, payer_id=participants[-1])
        assert sum(shares.values()) == amount
        assert set(shares) == set(participants)

    @pytest.mark.parametrize("amount", [1, 7, 100, 12_345])
    def test_shares_never_differ_by_more_than_one_paisa(self, amount):
        shares = equal_split(amount, [1, 2, 3, 4, 5], payer_id=3)
        assert max(shares.values()) - min(shares.values()) <= 1

    def test_rejects_zero_and_negative_amounts(self):
        with pytest.raises(SplitError, match="greater than zero"):
            equal_split(0, [1, 2])
        with pytest.raises(SplitError, match="greater than zero"):
            equal_split(-100, [1, 2])

    def test_rejects_empty_and_duplicate_participants(self):
        with pytest.raises(SplitError, match="at least one participant"):
            equal_split(100, [])
        with pytest.raises(SplitError, match="duplicate"):
            equal_split(100, [1, 1, 2])


class TestDistributionOrder:
    def test_payer_leads_then_ascending(self):
        assert distribution_order([3, 1, 2], payer_id=3) == [3, 1, 2]

    def test_without_a_payer_it_is_just_ascending(self):
        assert distribution_order([3, 1, 2], payer_id=None) == [1, 2, 3]


class TestExactSplit:
    def test_accepts_shares_that_reconcile(self):
        assert split_exact(1_000, {1: 600, 2: 400}) == {1: 600, 2: 400}

    def test_allows_a_zero_share(self):
        assert split_exact(1_000, {1: 1_000, 2: 0}) == {1: 1_000, 2: 0}

    def test_rejects_shares_that_do_not_reconcile(self):
        with pytest.raises(SplitError, match="shares total 900 paise but the expense is 1000"):
            split_exact(1_000, {1: 500, 2: 400})

    def test_rejects_a_negative_share(self):
        with pytest.raises(SplitError, match="cannot be negative"):
            split_exact(1_000, {1: 1_200, 2: -200})

    def test_rejects_a_float_share(self):
        with pytest.raises(SplitError, match="integer number of paise"):
            split_exact(1_000, {1: 500.0, 2: 500})


class TestPercentSplit:
    def test_even_halves(self):
        assert split_percent(1_000, {1: 50, 2: 50}, payer_id=1) == {1: 500, 2: 500}

    def test_thirds_distribute_the_leftover_paisa_to_the_payer(self):
        # 33.33 / 33.33 / 33.34 of 1000 paise floors to 999; the payer takes the
        # last paisa.
        shares = split_percent(1_000, {1: 33.33, 2: 33.33, 3: 33.34}, payer_id=2)
        assert shares == {1: 333, 2: 334, 3: 333}
        assert sum(shares.values()) == 1_000

    def test_handles_two_decimal_places(self):
        # 12.5% of 120050 floors to 15006 and 87.5% floors to 105043, leaving one
        # paisa for the payer.
        shares = split_percent(120_050, {1: 12.5, 2: 87.5}, payer_id=1)
        assert shares == {1: 15_007, 2: 105_043}
        assert sum(shares.values()) == 120_050

    def test_rejects_percentages_that_do_not_total_one_hundred(self):
        with pytest.raises(SplitError, match="add up to 100, got 99"):
            split_percent(1_000, {1: 50, 2: 49}, payer_id=1)

    def test_rejects_a_negative_percentage(self):
        with pytest.raises(SplitError, match="cannot be negative"):
            split_percent(1_000, {1: 110, 2: -10}, payer_id=1)


class TestComputeShares:
    def test_dispatches_equal(self):
        assert compute_shares(SplitMode.EQUAL, 100, [1, 2, 3], payer_id=1) == {1: 34, 2: 33, 3: 33}

    def test_dispatches_exact(self):
        assert compute_shares(
            SplitMode.EXACT, 100, [1, 2], payer_id=1, exact_paise={1: 40, 2: 60}
        ) == {1: 40, 2: 60}

    def test_dispatches_percent(self):
        assert compute_shares(
            SplitMode.PERCENT, 100, [1, 2], payer_id=1, percent_by_user={1: 25, 2: 75}
        ) == {1: 25, 2: 75}

    def test_exact_without_shares_is_an_error(self):
        with pytest.raises(SplitError, match="needs a share"):
            compute_shares(SplitMode.EXACT, 100, [1, 2], payer_id=1)

    def test_percent_without_percentages_is_an_error(self):
        with pytest.raises(SplitError, match="needs a percentage"):
            compute_shares(SplitMode.PERCENT, 100, [1, 2], payer_id=1)
