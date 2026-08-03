"""Randomised property tests over the split maths.

hypothesis is not an approved dependency, so this uses a fixed seed. Any failure
reproduces exactly, and the failing case is printed with its inputs.
"""

from __future__ import annotations

import random

from app.domain.balances import net_balances, pairwise_debts
from app.domain.simplify import simplify
from app.domain.splits import equal_split, split_percent
from app.domain.types import ExpenseRecord, SettlementRecord

SEED = 20260803
CASES = 500


def _random_group(rng: random.Random) -> tuple[list[int], list[ExpenseRecord], list[SettlementRecord]]:
    member_count = rng.randint(1, 12)
    member_ids = rng.sample(range(1, 500), member_count)

    expenses: list[ExpenseRecord] = []
    for expense_id in range(1, rng.randint(1, 15) + 1):
        amount = rng.randint(1, 5_000_000)
        payer = rng.choice(member_ids)
        participant_count = rng.randint(1, member_count)
        participants = rng.sample(member_ids, participant_count)
        shares = equal_split(amount, participants, payer_id=payer)
        expenses.append(
            ExpenseRecord(
                expense_id=expense_id, amount_paise=amount, paid_by=payer, shares=shares
            )
        )

    settlements: list[SettlementRecord] = []
    if member_count >= 2:
        for _ in range(rng.randint(0, 5)):
            sender, receiver = rng.sample(member_ids, 2)
            settlements.append(
                SettlementRecord(
                    from_user=sender,
                    to_user=receiver,
                    amount_paise=rng.randint(1, 1_000_000),
                )
            )

    return member_ids, expenses, settlements


class TestEqualSplitProperties:
    def test_shares_always_reconcile_to_the_amount(self):
        rng = random.Random(SEED)
        for _ in range(CASES):
            amount = rng.randint(1, 10_000_000)
            participants = rng.sample(range(1, 200), rng.randint(1, 20))
            payer = rng.choice(participants)
            shares = equal_split(amount, participants, payer_id=payer)
            assert sum(shares.values()) == amount, (amount, participants, payer)
            assert max(shares.values()) - min(shares.values()) <= 1, (amount, participants)
            assert min(shares.values()) >= 0, (amount, participants)

    def test_payer_never_receives_less_than_anyone_else(self):
        rng = random.Random(SEED + 1)
        for _ in range(CASES):
            amount = rng.randint(1, 10_000_000)
            participants = rng.sample(range(1, 200), rng.randint(1, 20))
            payer = rng.choice(participants)
            shares = equal_split(amount, participants, payer_id=payer)
            assert shares[payer] == max(shares.values()), (amount, participants, payer)


class TestPercentSplitProperties:
    def test_percentages_reconcile_to_the_amount(self):
        rng = random.Random(SEED + 2)
        for _ in range(CASES):
            amount = rng.randint(1, 10_000_000)
            participants = rng.sample(range(1, 200), rng.randint(1, 10))
            # Build whole-percent weights that add to exactly 100.
            weights = [rng.randint(1, 10) for _ in participants]
            total = sum(weights)
            percents = [w * 100 / total for w in weights]
            # Absorb float drift into the last participant.
            percents[-1] = 100 - sum(round(p, 2) for p in percents[:-1])
            percent_by_user = {
                user_id: round(p, 2) for user_id, p in zip(participants, percents, strict=True)
            }
            payer = rng.choice(participants)
            shares = split_percent(amount, percent_by_user, payer_id=payer)
            assert sum(shares.values()) == amount, (amount, percent_by_user)


class TestBalanceProperties:
    def test_group_balances_always_sum_to_zero(self):
        rng = random.Random(SEED + 3)
        for _ in range(CASES):
            member_ids, expenses, settlements = _random_group(rng)
            balances = net_balances(member_ids, expenses, settlements)
            assert sum(balances.values()) == 0, (member_ids, expenses, settlements)

    def test_simplified_transfers_settle_every_balance(self):
        rng = random.Random(SEED + 4)
        for _ in range(CASES):
            member_ids, expenses, settlements = _random_group(rng)
            balances = net_balances(member_ids, expenses, settlements)
            after = dict(balances)
            transfers = simplify(balances)

            for transfer in transfers:
                after[transfer.from_user] += transfer.amount_paise
                after[transfer.to_user] -= transfer.amount_paise
                assert transfer.amount_paise > 0
                assert transfer.from_user != transfer.to_user

            assert all(value == 0 for value in after.values()), (balances, transfers)
            non_zero = sum(1 for value in balances.values() if value != 0)
            assert len(transfers) <= max(non_zero - 1, 0), (balances, transfers)

    def test_pairwise_debts_agree_with_net_balances(self):
        rng = random.Random(SEED + 5)
        for _ in range(CASES):
            member_ids, expenses, settlements = _random_group(rng)
            balances = net_balances(member_ids, expenses, settlements)

            # Collapsing the raw pairwise view must give the same net position.
            from_pairwise: dict[int, int] = {user_id: 0 for user_id in balances}
            for transfer in pairwise_debts(expenses, settlements):
                from_pairwise[transfer.from_user] -= transfer.amount_paise
                from_pairwise[transfer.to_user] += transfer.amount_paise

            assert from_pairwise == balances, (expenses, settlements)

    def test_deleting_an_expense_recomputes_to_the_remaining_balance(self):
        rng = random.Random(SEED + 6)
        for _ in range(200):
            member_ids, expenses, settlements = _random_group(rng)
            dropped = rng.randrange(len(expenses))
            remaining = [e for i, e in enumerate(expenses) if i != dropped]

            with_all = net_balances(member_ids, expenses, settlements)
            without_one = net_balances(member_ids, remaining, settlements)
            just_the_one = net_balances(member_ids, [expenses[dropped]], [])

            for user_id, value in without_one.items():
                assert value == with_all[user_id] - just_the_one.get(user_id, 0)
