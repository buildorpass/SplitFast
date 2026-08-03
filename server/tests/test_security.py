"""Password hashing and the hand-rolled HS256 token."""

from __future__ import annotations

import base64
import json
import time

import pytest

from app.core.security import (
    TokenError,
    create_access_token,
    decode_access_token,
    generate_invite_code,
    hash_password,
    pick_avatar_color,
    user_id_from_token,
    verify_password,
)


class TestPasswordHashing:
    def test_round_trips(self):
        stored = hash_password("correct-horse-battery")
        assert verify_password("correct-horse-battery", stored)

    def test_rejects_the_wrong_password(self):
        assert not verify_password("nope", hash_password("correct-horse-battery"))

    def test_uses_bcrypt(self):
        assert hash_password("abc12345").startswith("$2b$")

    def test_salts_so_two_hashes_differ(self):
        assert hash_password("abc12345") != hash_password("abc12345")

    def test_accepts_a_password_longer_than_bcrypts_72_byte_limit(self):
        # bcrypt 5 raises rather than truncating, so long passphrases are
        # pre-hashed. This is the regression guard for that.
        long_password = "\u00e9" * 200
        stored = hash_password(long_password)
        assert verify_password(long_password, stored)
        assert not verify_password("\u00e9" * 199, stored)

    def test_a_corrupt_stored_hash_reads_as_a_wrong_password(self):
        assert not verify_password("anything", "not-a-bcrypt-hash")


class TestAccessToken:
    def test_round_trips_the_user_id(self):
        assert user_id_from_token(create_access_token(42)) == 42

    def test_has_three_segments(self):
        assert len(create_access_token(1).split(".")) == 3

    def test_rejects_a_tampered_payload(self):
        header, payload, signature = create_access_token(1).split(".")
        forged_payload = base64.urlsafe_b64encode(
            json.dumps({"sub": "999", "exp": int(time.time()) + 60}).encode()
        ).rstrip(b"=").decode()
        with pytest.raises(TokenError, match="signature mismatch"):
            decode_access_token(f"{header}.{forged_payload}.{signature}")

    def test_rejects_an_expired_token(self):
        with pytest.raises(TokenError, match="expired"):
            decode_access_token(create_access_token(1, ttl_seconds=-1))

    def test_rejects_the_alg_none_downgrade(self):
        # A token whose header claims no signature must not be accepted even if
        # the attacker recomputes nothing.
        _, payload, _ = create_access_token(1).split(".")
        header = base64.urlsafe_b64encode(
            json.dumps({"alg": "none", "typ": "JWT"}).encode()
        ).rstrip(b"=").decode()
        with pytest.raises(TokenError):
            decode_access_token(f"{header}.{payload}.")

    @pytest.mark.parametrize("bad", ["", "a", "a.b", "a.b.c.d", "not-a-token"])
    def test_rejects_malformed_input(self, bad):
        with pytest.raises(TokenError):
            decode_access_token(bad)

    def test_two_tokens_for_the_same_user_differ(self):
        # The jti keeps otherwise identical tokens distinct.
        assert create_access_token(7) != create_access_token(7)


class TestInviteCodes:
    def test_is_six_characters(self):
        assert len(generate_invite_code()) == 6

    def test_avoids_characters_that_are_ambiguous_out_loud(self):
        codes = "".join(generate_invite_code() for _ in range(300))
        assert not set(codes) & set("IO01")

    def test_is_not_obviously_repeating(self):
        assert len({generate_invite_code() for _ in range(100)}) > 90


class TestAvatarColor:
    def test_is_stable_for_the_same_input(self):
        assert pick_avatar_color("a@example.com") == pick_avatar_color("a@example.com")

    def test_is_a_hex_colour(self):
        colour = pick_avatar_color("a@example.com")
        assert colour.startswith("#") and len(colour) == 7
