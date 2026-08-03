"""Shared field types.

EmailStr is deliberately absent: pydantic cannot build it without
email-validator, which is not an approved dependency. The pattern below rejects
whitespace, requires a single @, and requires a dotted domain.
"""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

EMAIL_PATTERN = r"^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$"

Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        min_length=5,
        max_length=320,
        pattern=EMAIL_PATTERN,
    ),
]

Password = Annotated[str, Field(min_length=8, max_length=128)]

DisplayName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]

InviteCode = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_upper=True, min_length=4, max_length=16),
]

# Money is always an integer count of paise, never a float or a Decimal.
AmountPaise = Annotated[int, Field(gt=0, le=10**12)]
SharePaise = Annotated[int, Field(ge=0, le=10**12)]
Percent = Annotated[float, Field(ge=0, le=100)]


class ApiModel(BaseModel):
    """Base for response models read straight off ORM instances."""

    model_config = ConfigDict(from_attributes=True)
