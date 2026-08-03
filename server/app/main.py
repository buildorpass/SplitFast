"""FastAPI application.

Creating the app has no side effects: no connections are opened at import, so
scripts/export_openapi.py can read the schema without a database.

Domain and service errors are mapped to status codes by the handlers registered
here rather than by try/except in every route.
"""

from __future__ import annotations

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import auth, expenses, groups, settlements
from app.core.config import settings
from app.domain.types import SplitError
from app.services.expenses import ExpenseNotFoundError
from app.services.groups import (
    AlreadyMemberError,
    InviteCodeNotFoundError,
    NotAGroupMemberError,
)
from app.services.users import EmailTakenError, InvalidCredentialsError

app = FastAPI(
    title="SplitFast",
    version="0.1.0",
    description="Fast expense splitting.",
    openapi_url="/api/openapi.json",
    docs_url="/api/docs",
)

# The dev client is served by vite and proxies /api, so same-origin in practice.
# CORS stays credentialed and explicit for any other host.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _error(status_code: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"detail": message})


@app.exception_handler(SplitError)
def _handle_split_error(_request: Request, exc: SplitError) -> JSONResponse:
    """The split invariant is the one the spec calls out for 422."""
    return _error(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc))


@app.exception_handler(NotAGroupMemberError)
def _handle_not_a_member(_request: Request, exc: NotAGroupMemberError) -> JSONResponse:
    return _error(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc))


@app.exception_handler(ExpenseNotFoundError)
def _handle_expense_missing(_request: Request, _exc: ExpenseNotFoundError) -> JSONResponse:
    return _error(status.HTTP_404_NOT_FOUND, "Expense not found")


@app.exception_handler(InviteCodeNotFoundError)
def _handle_bad_invite(_request: Request, _exc: InviteCodeNotFoundError) -> JSONResponse:
    return _error(status.HTTP_404_NOT_FOUND, "No group has that invite code")


@app.exception_handler(AlreadyMemberError)
def _handle_already_member(_request: Request, _exc: AlreadyMemberError) -> JSONResponse:
    return _error(status.HTTP_409_CONFLICT, "You are already in this group")


@app.exception_handler(EmailTakenError)
def _handle_email_taken(_request: Request, _exc: EmailTakenError) -> JSONResponse:
    return _error(status.HTTP_409_CONFLICT, "That email is already registered")


@app.exception_handler(InvalidCredentialsError)
def _handle_bad_credentials(_request: Request, _exc: InvalidCredentialsError) -> JSONResponse:
    # Deliberately vague: never reveal whether the address exists.
    return _error(status.HTTP_401_UNAUTHORIZED, "That email and password do not match")


app.include_router(auth.router, prefix="/api")
app.include_router(groups.router, prefix="/api")
app.include_router(expenses.router, prefix="/api")
app.include_router(settlements.router, prefix="/api")


@app.get("/api/health", tags=["meta"])
def health() -> dict[str, str]:
    return {"status": "ok"}
