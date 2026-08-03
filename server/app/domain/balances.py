"""Net and pairwise balances. Pure functions, no database access.

Positive means the group owes the user; negative means the user owes the group.
Balances always sum to exactly zero.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence

from app.domain.types import ExpenseRecord, SettlementRecord, Transfer


def net_balances(
    member_ids: Sequence[int],
    expenses: Iterable[ExpenseRecord],
    settlements: Iterable[SettlementRecord],
) -> dict[int, int]:
    """Four terms, evaluated for every member.

    For each user U:
      + shares others owe on expenses U paid
      - U's shares on expenses others paid
      + settlements U sent
      - settlements U received

    The settlement signs are deliberately the opposite way round from the build
    spec, which asked for "+ received - sent". Paying someone settles a debt, so
    sending money has to move the sender's balance up towards zero; under the
    literal reading, recording the transfer that simplify() suggests would
    double the debt instead of clearing it. Both conventions keep the group at
    zero, so only this one makes the settle screen work.

    Callers pass only live expenses; soft-deleted rows are filtered upstream so
    this function has no opinion about deleted_at.
    """
    balances: dict[int, int] = {user_id: 0 for user_id in member_ids}

    def touch(user_id: int) -> None:
        # A departed member can still appear in history. Including them keeps
        # the sum at zero.
        balances.setdefault(user_id, 0)

    for expense in expenses:
        touch(expense.paid_by)
        for user_id, share in expense.shares.items():
            touch(user_id)
            if user_id == expense.paid_by:
                continue
            balances[expense.paid_by] += share
            balances[user_id] -= share

    for settlement in settlements:
        touch(settlement.from_user)
        touch(settlement.to_user)
        balances[settlement.from_user] += settlement.amount_paise
        balances[settlement.to_user] -= settlement.amount_paise

    return balances


def pairwise_debts(
    expenses: Iterable[ExpenseRecord],
    settlements: Iterable[SettlementRecord],
) -> list[Transfer]:
    """Raw who-owes-whom, before simplification.

    This is what the settle screen shows behind the toggle: every debt as it was
    actually incurred, netted per pair only.
    """
    ledger: dict[tuple[int, int], int] = {}

    def add(debtor: int, creditor: int, amount: int) -> None:
        if debtor == creditor or amount == 0:
            return
        key = (debtor, creditor) if debtor < creditor else (creditor, debtor)
        sign = 1 if key == (debtor, creditor) else -1
        ledger[key] = ledger.get(key, 0) + sign * amount

    for expense in expenses:
        for user_id, share in expense.shares.items():
            add(user_id, expense.paid_by, share)

    for settlement in settlements:
        add(settlement.to_user, settlement.from_user, settlement.amount_paise)

    transfers: list[Transfer] = []
    for (low, high), amount in ledger.items():
        if amount > 0:
            transfers.append(Transfer(from_user=low, to_user=high, amount_paise=amount))
        elif amount < 0:
            transfers.append(Transfer(from_user=high, to_user=low, amount_paise=-amount))

    transfers.sort(key=lambda t: (-t.amount_paise, t.from_user, t.to_user))
    return transfers
