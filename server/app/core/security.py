"""Password hashing and session tokens.

bcrypt is called directly rather than through passlib: passlib is unmaintained,
imports the stdlib `crypt` module that Python 3.13 removed, and its bcrypt
backend detection breaks against bcrypt 5.x.

The HS256 token is signed here with hmac and hashlib rather than with PyJWT,
which is not an approved dependency. The format is standard compact JWS, so
swapping PyJWT back in later is a drop-in change.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any

import bcrypt

from app.core.config import settings

# bcrypt hashes at most 72 bytes and raises above that instead of truncating.
# Pre-hashing keeps long passphrases usable without a silent cut.
_BCRYPT_MAX_BYTES = 72


class TokenError(Exception):
    """The token is missing, malformed, tampered with, or expired."""


def hash_password(password: str) -> str:
    payload = _password_bytes(password)
    return bcrypt.hashpw(payload, bcrypt.gensalt()).decode("ascii")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(_password_bytes(password), password_hash.encode("ascii"))
    except (ValueError, TypeError):
        # A malformed stored hash must read as "wrong password", never as a crash.
        return False


def _password_bytes(password: str) -> bytes:
    raw = password.encode("utf-8")
    if len(raw) <= _BCRYPT_MAX_BYTES:
        return raw
    # base64 of a sha256 keeps it inside bcrypt's limit without losing entropy.
    return base64.b64encode(hashlib.sha256(raw).digest())


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    try:
        return base64.urlsafe_b64decode(value + padding)
    except Exception as exc:
        raise TokenError("token segment is not valid base64url") from exc


def _sign(signing_input: bytes) -> str:
    digest = hmac.new(settings.jwt_secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return _b64url_encode(digest)


def create_access_token(user_id: int, ttl_seconds: int | None = None) -> str:
    """Compact JWS, HS256, with sub / iat / exp / jti."""
    ttl = settings.jwt_ttl_seconds if ttl_seconds is None else ttl_seconds
    issued_at = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": str(user_id),
        "iat": issued_at,
        "exp": issued_at + ttl,
        "jti": secrets.token_urlsafe(8),
    }
    segments = [
        _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8")),
        _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")),
    ]
    signing_input = ".".join(segments).encode("ascii")
    segments.append(_sign(signing_input))
    return ".".join(segments)


def decode_access_token(token: str) -> dict[str, Any]:
    """Verify signature and expiry, then return the claims.

    Raises TokenError for anything suspect. The algorithm is read from the
    header only to reject it if it is not HS256, so "alg": "none" and
    algorithm-confusion attempts cannot get through.
    """
    parts = token.split(".")
    if len(parts) != 3:
        raise TokenError("token must have three segments")

    header_segment, payload_segment, signature = parts
    signing_input = f"{header_segment}.{payload_segment}".encode("ascii")

    if not hmac.compare_digest(_sign(signing_input), signature):
        raise TokenError("signature mismatch")

    try:
        header = json.loads(_b64url_decode(header_segment))
        payload = json.loads(_b64url_decode(payload_segment))
    except json.JSONDecodeError as exc:
        raise TokenError("token segment is not valid JSON") from exc

    if not isinstance(header, dict) or header.get("alg") != "HS256":
        raise TokenError("unsupported token algorithm")
    if not isinstance(payload, dict):
        raise TokenError("token payload is not an object")

    expires_at = payload.get("exp")
    if not isinstance(expires_at, int) or expires_at <= int(time.time()):
        raise TokenError("token has expired")

    return payload


def user_id_from_token(token: str) -> int:
    payload = decode_access_token(token)
    subject = payload.get("sub")
    try:
        return int(subject)
    except (TypeError, ValueError) as exc:
        raise TokenError("token subject is not a user id") from exc


def generate_invite_code() -> str:
    """Short, unambiguous, shareable out loud.

    No I, O, 0 or 1, so codes survive being read over a phone.
    """
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(6))


AVATAR_COLORS = (
    "#4F8CFF",
    "#3FB950",
    "#F85149",
    "#D29922",
    "#A371F7",
    "#39C5CF",
    "#DB6D28",
    "#EC6CB9",
)


def pick_avatar_color(seed: str) -> str:
    """Stable per user, so the same person is the same colour everywhere."""
    digest = hashlib.sha256(seed.encode("utf-8")).digest()
    return AVATAR_COLORS[digest[0] % len(AVATAR_COLORS)]
