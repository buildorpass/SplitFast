"""Request schema validation.

Email validation is a regex rather than pydantic's EmailStr, which cannot be
imported without email-validator. These cases pin down what the regex accepts.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.domain.types import SplitMode
from app.schemas.auth import LoginRequest, SignupRequest
from app.schemas.expense import ExpenseCreate, SplitInput
from app.schemas.settlement import SettlementCreate


class TestEmailValidation:
    @pytest.mark.parametrize(
        "email",
        [
            "a@b.co",
            "first.last@example.com",
            "user+tag@example.co.uk",
            "user_name@sub.domain.example.com",
            "123@456.com",
        ],
    )
    def test_accepts_ordinary_addresses(self, email):
        assert LoginRequest(email=email, password="correct-horse-1").email == email.lower()

    @pytest.mark.parametrize(
        "email",
        [
            "no-at-sign.com",
            "two@@example.com",
            "no-domain-dot@example",
            "spaces in@example.com",
            "trailing@example.com x",
            "@example.com",
            "user@",
            "user@.com",
        ],
    )
    def test_rejects_malformed_addresses(self, email):
        with pytest.raises(ValidationError):
            LoginRequest(email=email, password="correct-horse-1")

    def test_lowercases_and_trims(self):
        parsed = LoginRequest(email="  MiXeD@Example.COM  ", password="correct-horse-1")
        assert parsed.email == "mixed@example.com"


class TestSignupValidation:
    def test_rejects_a_short_password(self):
        with pytest.raises(ValidationError):
            SignupRequest(email="a@b.co", password="short", display_name="A")

    def test_rejects_a_blank_display_name(self):
        with pytest.raises(ValidationError):
            SignupRequest(email="a@b.co", password="correct-horse-1", display_name="   ")

    def test_trims_the_display_name(self):
        parsed = SignupRequest(
            email="a@b.co", password="correct-horse-1", display_name="  Alice  "
        )
        assert parsed.display_name == "Alice"


class TestSplitInput:
    def test_equal_split_needs_only_participants(self):
        assert SplitInput(participant_ids=[1, 2]).mode is SplitMode.EQUAL

    def test_rejects_duplicate_participants(self):
        with pytest.raises(ValidationError, match="duplicate"):
            SplitInput(participant_ids=[1, 1])

    def test_rejects_an_empty_participant_list(self):
        with pytest.raises(ValidationError):
            SplitInput(participant_ids=[])

    def test_exact_mode_requires_shares(self):
        with pytest.raises(ValidationError, match="exact_paise is required"):
            SplitInput(mode=SplitMode.EXACT, participant_ids=[1, 2])

    def test_exact_shares_must_cover_the_participants(self):
        with pytest.raises(ValidationError, match="exactly the participants"):
            SplitInput(mode=SplitMode.EXACT, participant_ids=[1, 2], exact_paise={1: 100})

    def test_percent_mode_requires_percentages(self):
        with pytest.raises(ValidationError, match="percent is required"):
            SplitInput(mode=SplitMode.PERCENT, participant_ids=[1, 2])

    def test_json_object_keys_coerce_to_user_ids(self):
        # JSON has string keys; the split map must still land as ints.
        parsed = SplitInput.model_validate(
            {"mode": "exact", "participant_ids": [1, 2], "exact_paise": {"1": 60, "2": 40}}
        )
        assert parsed.exact_paise == {1: 60, 2: 40}


class TestExpenseCreate:
    def _payload(self, **overrides):
        payload = {
            "title": "Dinner",
            "amount_paise": 120_000,
            "paid_by": 1,
            "spent_at": "2026-08-03",
            "split": {"participant_ids": [1, 2]},
        }
        payload.update(overrides)
        return payload

    def test_accepts_a_well_formed_payload(self):
        parsed = ExpenseCreate.model_validate(self._payload())
        assert parsed.amount_paise == 120_000
        assert parsed.spent_at.isoformat() == "2026-08-03"

    def test_rejects_a_zero_amount(self):
        with pytest.raises(ValidationError):
            ExpenseCreate.model_validate(self._payload(amount_paise=0))

    def test_rejects_a_negative_amount(self):
        with pytest.raises(ValidationError):
            ExpenseCreate.model_validate(self._payload(amount_paise=-1))

    def test_rejects_a_fractional_amount(self):
        # Money is integer paise. 120000.5 paise is not a thing.
        with pytest.raises(ValidationError):
            ExpenseCreate.model_validate(self._payload(amount_paise=120_000.5))

    def test_rejects_a_blank_title(self):
        with pytest.raises(ValidationError):
            ExpenseCreate.model_validate(self._payload(title="   "))

    def test_trims_the_title(self):
        assert ExpenseCreate.model_validate(self._payload(title=" Dinner ")).title == "Dinner"


class TestSettlementCreate:
    def test_accepts_two_different_people(self):
        assert SettlementCreate(from_user=1, to_user=2, amount_paise=100).amount_paise == 100

    def test_rejects_paying_yourself(self):
        with pytest.raises(ValidationError, match="two different people"):
            SettlementCreate(from_user=1, to_user=1, amount_paise=100)

    def test_rejects_a_zero_amount(self):
        with pytest.raises(ValidationError):
            SettlementCreate(from_user=1, to_user=2, amount_paise=0)
