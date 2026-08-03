"""Split math. Pure functions, integer paise, no database access.

Every function reconciles exactly: the returned shares always sum to the
expense total. Remainder paise go to the payer first, then to the remaining
participants ordered by user id, one paisa at a time.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence

from app.domain.types import SplitError, SplitMode

# Percentages arrive as decimals like 33.33 and are held as hundredths of a
# percent so the rest of the maths is integer-only.
_BASIS_POINTS_TOTAL = 10_000


def distribution_order(participant_ids: Sequence[int], payer_id: int | None) -> list[int]:
    """Payer first, then everyone else ascending by user id.

    When the payer is not a participant there is no one to favour, so the order
    is simply ascending. That is the documented behaviour for the
    payer-excluded case.
    """
    others = sorted(pid for pid in participant_ids if pid != payer_id)
    if payer_id is not None and payer_id in participant_ids:
        return [payer_id, *others]
    return others


def _validate_participants(participant_ids: Sequence[int]) -> None:
    if not participant_ids:
        raise SplitError("an expense needs at least one participant")
    if len(set(participant_ids)) != len(participant_ids):
        raise SplitError("participants contain a duplicate user id")


def _validate_amount(amount_paise: int) -> None:
    if not isinstance(amount_paise, int) or isinstance(amount_paise, bool):
        raise SplitError("amount must be an integer number of paise")
    if amount_paise <= 0:
        raise SplitError("amount must be greater than zero")


def _distribute_remainder(
    shares: dict[int, int], remainder: int, order: Sequence[int]
) -> dict[int, int]:
    """Hand out `remainder` paise, one each, following `order`."""
    if remainder < 0:
        raise SplitError("cannot distribute a negative remainder")
    if remainder > len(order):
        raise SplitError("remainder exceeds the number of participants")
    for user_id in order[:remainder]:
        shares[user_id] += 1
    return shares


def equal_split(
    amount_paise: int, participant_ids: Sequence[int], payer_id: int | None = None
) -> dict[int, int]:
    """Split evenly, giving leftover paise to the payer first."""
    _validate_amount(amount_paise)
    _validate_participants(participant_ids)

    order = distribution_order(participant_ids, payer_id)
    base, remainder = divmod(amount_paise, len(order))
    shares = {user_id: base for user_id in order}
    return _distribute_remainder(shares, remainder, order)


def split_exact(amount_paise: int, shares_paise: Mapping[int, int]) -> dict[int, int]:
    """Take shares as given, but only if they already reconcile."""
    _validate_amount(amount_paise)
    _validate_participants(list(shares_paise.keys()))

    for user_id, share in shares_paise.items():
        if not isinstance(share, int) or isinstance(share, bool):
            raise SplitError(f"share for user {user_id} must be an integer number of paise")
        if share < 0:
            raise SplitError(f"share for user {user_id} cannot be negative")

    total = sum(shares_paise.values())
    if total != amount_paise:
        raise SplitError(
            f"shares total {total} paise but the expense is {amount_paise} paise"
        )
    return dict(shares_paise)


def split_percent(
    amount_paise: int,
    percent_by_user: Mapping[int, float],
    payer_id: int | None = None,
) -> dict[int, int]:
    """Convert percentages to paise, then distribute the remainder."""
    _validate_amount(amount_paise)
    _validate_participants(list(percent_by_user.keys()))

    basis_points: dict[int, int] = {}
    for user_id, percent in percent_by_user.items():
        if percent < 0:
            raise SplitError(f"percentage for user {user_id} cannot be negative")
        basis_points[user_id] = round(percent * 100)

    total_bp = sum(basis_points.values())
    if total_bp != _BASIS_POINTS_TOTAL:
        raise SplitError(f"percentages must add up to 100, got {total_bp / 100:g}")

    shares = {
        user_id: amount_paise * bp // _BASIS_POINTS_TOTAL for user_id, bp in basis_points.items()
    }
    remainder = amount_paise - sum(shares.values())
    order = distribution_order(list(percent_by_user.keys()), payer_id)
    return _distribute_remainder(shares, remainder, order)


def compute_shares(
    mode: SplitMode,
    amount_paise: int,
    participant_ids: Sequence[int],
    payer_id: int | None = None,
    exact_paise: Mapping[int, int] | None = None,
    percent_by_user: Mapping[int, float] | None = None,
) -> dict[int, int]:
    """One entry point for the service layer to call."""
    if mode is SplitMode.EQUAL:
        return equal_split(amount_paise, participant_ids, payer_id)
    if mode is SplitMode.EXACT:
        if not exact_paise:
            raise SplitError("an exact split needs a share for each participant")
        return split_exact(amount_paise, exact_paise)
    if mode is SplitMode.PERCENT:
        if not percent_by_user:
            raise SplitError("a percentage split needs a percentage for each participant")
        return split_percent(amount_paise, percent_by_user, payer_id)
    raise SplitError(f"unknown split mode {mode!r}")
