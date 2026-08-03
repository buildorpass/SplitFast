"""Settings from the environment, with a stdlib .env reader.

pydantic-settings and python-dotenv are not approved dependencies here, so this
parses the file itself. Real environment variables always win over .env.
"""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
SERVER_ROOT = Path(__file__).resolve().parents[2]


def _load_dotenv() -> dict[str, str]:
    values: dict[str, str] = {}
    for candidate in (REPO_ROOT / ".env", SERVER_ROOT / ".env"):
        if not candidate.is_file():
            continue
        for raw in candidate.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            values[key.strip()] = value.strip().strip("\"'")
    return values


class Settings:
    """Read once at import. Tests override via environment variables."""

    def __init__(self) -> None:
        dotenv = _load_dotenv()

        def get(key: str, default: str) -> str:
            return os.environ.get(key) or dotenv.get(key) or default

        # The one place the database is named. Postgres is a change to this line.
        self.database_url: str = get("DATABASE_URL", "sqlite:///./splitfast.db")
        self.jwt_secret: str = get("JWT_SECRET", "dev-secret-change-me")
        self.jwt_ttl_seconds: int = int(get("JWT_TTL_SECONDS", str(14 * 24 * 3600)))
        self.cookie_secure: bool = get("COOKIE_SECURE", "0") not in ("0", "", "false", "False")
        self.cookie_name: str = "splitfast_session"
        self.cors_origins: list[str] = [
            origin.strip()
            for origin in get("CORS_ORIGINS", "http://localhost:5173").split(",")
            if origin.strip()
        ]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
