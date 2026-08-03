"""Recording a suggested transfer must actually settle the group.

This pins down the settlement sign convention, which is the one place the
implementation deliberately differs from the build spec. If someone "fixes"
net_balances to read "+ received - sent", these tests fail loudly.
"""

from __future__ import annotations

import random

from app.domain.balances import net_balances
from app.domain.simplify import simplify
from app.domain.splits import equal_split
from app.domain.types import ExpenseRecord, SettlementRecord


def test_settling_the_only_debt_zeroes_both_parties():
    expenses = [ExpenseRecord(1, 100, paid_by=1, shares={1: 50, 2: 50})]
    balances = net_balances([1, 2], expenses, [])
    assert balances == {1: 50, 2: -50}

    (transfer,) = simplify(balances)
    assert (transfer.from_user, transfer.to_user, transfer.amount_paise) == (2, 1, 50)

    settled = net_balances(
        [1, 2],
        expenses,
        [
            SettlementRecord(
                from_user=transfer.from_user,
                to_user=transfer.to_user,
                amount_paise=transfer.amount_paise,
            )
        ],
    )
    assert settled == {1: 0, 2: 0}


def test_recording_every_suggested_transfer_settles_any_group():
    rng = random.Random(4242)
    for _ in range(200):
        member_ids = rng.sample(range(1, 100), rng.randint(2, 8))
        expenses = []
        for expense_id in range(1, rng.randint(1, 10) + 1):
            amount = rng.randint(1, 2_000_000)
            payer = rng.choice(member_ids)
            participants = rng.sample(member_ids, rng.randint(1, len(member_ids)))
            expenses.append(
                ExpenseRecord(
                    expense_id=expense_id,
                    amount_paise=amount,
                    paid_by=payer,
                    shares=equal_split(amount, participants, payer_id=payer),
                )
            )

        balances = net_balances(member_ids, expenses, [])
        settlements = [
            SettlementRecord(t.from_user, t.to_user, t.amount_paise) for t in simplify(balances)
        ]

        after = net_balances(member_ids, expenses, settlements)
        assert all(value == 0 for value in after.values()), (balances, settlements, after)
