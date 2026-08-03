"""The auth dependency, exercised directly.

httpx is not available so there is no TestClient; get_current_user and
require_group_member are called with a hand-built Request scope instead, which
is what FastAPI would hand them.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException, Request

from app.api.deps import get_current_user, require_group_member
from app.core.config import settings
from app.core.security import create_access_token
from app.services import groups as group_service
from app.services import users as user_service


def request_with_cookie(token: str | None) -> Request:
    headers = []
    if token is not None:
        headers.append((b"cookie", f"{settings.cookie_name}={token}".encode()))
    return Request({"type": "http", "method": "GET", "path": "/", "headers": headers})


class TestGetCurrentUser:
    def test_resolves_a_valid_cookie(self, db, alice):
        user = get_current_user(request_with_cookie(create_access_token(alice.id)), db)
        assert user.id == alice.id

    def test_rejects_a_missing_cookie(self, db):
        with pytest.raises(HTTPException) as caught:
            get_current_user(request_with_cookie(None), db)
        assert caught.value.status_code == 401

    def test_rejects_a_garbage_cookie(self, db):
        with pytest.raises(HTTPException) as caught:
            get_current_user(request_with_cookie("not-a-token"), db)
        assert caught.value.status_code == 401

    def test_rejects_an_expired_cookie(self, db, alice):
        token = create_access_token(alice.id, ttl_seconds=-5)
        with pytest.raises(HTTPException) as caught:
            get_current_user(request_with_cookie(token), db)
        assert caught.value.status_code == 401

    def test_rejects_a_token_for_a_user_that_no_longer_exists(self, db):
        with pytest.raises(HTTPException) as caught:
            get_current_user(request_with_cookie(create_access_token(4242)), db)
        assert caught.value.status_code == 401


class TestRequireGroupMember:
    def test_returns_the_group_for_a_member(self, db, alice, group):
        assert require_group_member(group.id, alice, db).id == group.id

    def test_hides_a_group_the_user_is_not_in(self, db, group, make_user):
        outsider = make_user("Outsider")
        with pytest.raises(HTTPException) as caught:
            require_group_member(group.id, outsider, db)
        # 404 not 403: a valid session must not be able to probe which group ids
        # exist.
        assert caught.value.status_code == 404
        assert caught.value.detail == "Group not found"

    def test_missing_group_and_forbidden_group_are_indistinguishable(self, db, group, make_user):
        outsider = make_user("Outsider")
        with pytest.raises(HTTPException) as forbidden:
            require_group_member(group.id, outsider, db)
        with pytest.raises(HTTPException) as missing:
            require_group_member(999_999, outsider, db)
        assert forbidden.value.status_code == missing.value.status_code
        assert forbidden.value.detail == missing.value.detail

    def test_admits_a_user_who_joined_by_invite_code(self, db, group, make_user):
        joiner = make_user("Joiner")
        group_service.join_by_invite_code(db, invite_code=group.invite_code, user=joiner)
        assert require_group_member(group.id, joiner, db).id == group.id


class TestSignInFlow:
    def test_authenticates_with_the_right_password(self, db):
        created = user_service.create_user(
            db, email="Test@Example.com", password="correct-horse-1", display_name="Test"
        )
        signed_in = user_service.authenticate(
            db, email="test@example.com", password="correct-horse-1"
        )
        assert signed_in.id == created.id

    def test_email_is_stored_lowercased(self, db):
        user = user_service.create_user(
            db, email="MiXeD@Example.com", password="correct-horse-1", display_name="Test"
        )
        assert user.email == "mixed@example.com"

    def test_rejects_the_wrong_password(self, db, alice):
        with pytest.raises(user_service.InvalidCredentialsError):
            user_service.authenticate(db, email=alice.email, password="wrong-password")

    def test_rejects_an_unknown_email(self, db):
        with pytest.raises(user_service.InvalidCredentialsError):
            user_service.authenticate(db, email="nobody@example.com", password="whatever1")

    def test_a_duplicate_email_is_rejected(self, db):
        user_service.create_user(
            db, email="dup@example.com", password="correct-horse-1", display_name="First"
        )
        with pytest.raises(user_service.EmailTakenError):
            user_service.create_user(
                db, email="dup@example.com", password="correct-horse-2", display_name="Second"
            )

    def test_the_password_is_never_stored_in_the_clear(self, db):
        user = user_service.create_user(
            db, email="secret@example.com", password="correct-horse-1", display_name="Test"
        )
        assert "correct-horse-1" not in user.password_hash
