"""Minimum transfer set. Pure functions, no database access."""

from __future__ import annotations

from collections.abc import Mapping

from app.domain.types import Transfer


def simplify(balances: Mapping[int, int]) -> list[Transfer]:
    """Greedily match the largest creditor with the largest debtor.

    Each pass zeroes at least one party, so a group of n settles in at most
    n - 1 transfers. Ties break on the lower user id, which keeps the output
    stable for the same input.
    """
    total = sum(balances.values())
    if total != 0:
        raise ValueError(f"balances must sum to zero before simplifying, got {total}")

    creditors = sorted(
        ((user_id, amount) for user_id, amount in balances.items() if amount > 0),
        key=lambda pair: (-pair[1], pair[0]),
    )
    debtors = sorted(
        ((user_id, -amount) for user_id, amount in balances.items() if amount < 0),
        key=lambda pair: (-pair[1], pair[0]),
    )

    transfers: list[Transfer] = []
    credit_index = 0
    debit_index = 0
    credit_left = creditors[credit_index][1] if creditors else 0
    debit_left = debtors[debit_index][1] if debtors else 0

    while credit_index < len(creditors) and debit_index < len(debtors):
        creditor_id = creditors[credit_index][0]
        debtor_id = debtors[debit_index][0]
        amount = min(credit_left, debit_left)

        if amount > 0:
            transfers.append(
                Transfer(from_user=debtor_id, to_user=creditor_id, amount_paise=amount)
            )

        credit_left -= amount
        debit_left -= amount

        if credit_left == 0:
            credit_index += 1
            if credit_index < len(creditors):
                credit_left = creditors[credit_index][1]
        if debit_left == 0:
            debit_index += 1
            if debit_index < len(debtors):
                debit_left = debtors[debit_index][1]

    transfers.sort(key=lambda t: (-t.amount_paise, t.from_user, t.to_user))
    return transfers
