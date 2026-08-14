# SplitFast

Fast expense splitting. Type `Cab 400 with Rahul, Priya yesterday` into one box
and press Enter.

## Requirements

- Python 3.12+ (developed and tested on 3.14)
- Node 20+
- GNU make is optional; every target has an `npm run` equivalent

## Setup

```bash
python -m venv server/.venv
server/.venv/Scripts/python -m pip install -r server/requirements-dev.txt   # POSIX: server/.venv/bin/python
cd client && npm install && cd ..
cp .env.example .env
npm run fonts      # downloads self-hosted Inter into client/public/fonts
npm run migrate    # creates the SQLite database
npm run dev        # or: make dev
```

The client runs on <http://localhost:5173> and proxies `/api` to uvicorn on 8000.

## Commands

| npm | make | what it does |
| --- | --- | --- |
| `npm run dev` | `make dev` | uvicorn --reload and vite together |
| `npm run types` | `make types` | regenerates `client/src/api/types.ts` from the OpenAPI schema |
| `npm test` | `make test` | pytest and vitest |
| `npm run migrate` | `make migrate` | `alembic upgrade head` |
| `npm run fonts` | `make fonts` | downloads the Inter woff2 files |

## Layout

```
client/          Vite + React 18 + TypeScript + Tailwind v4 + Zustand
  src/api/types.ts    GENERATED from OpenAPI; never edit by hand
  src/lib/parse.ts    the command bar parser, pure and client-side
server/
  app/domain/    pure split math, no database access
  app/services/  transactions and ORM access
  app/api/       routes plus the auth dependency
  app/models/    SQLAlchemy 2.0 models
  alembic/       migrations
```

## Conventions worth knowing

- **All money is integer paise.** Nothing in the database is a float or a
  `Decimal`. Rupee formatting happens at render time only.
- **The DSN lives in one env var**, `DATABASE_URL`. Every query goes through the
  ORM, so moving to Postgres is a change to that URL and nothing else.
- **`SUM(expense_splits.share_paise) == expenses.amount_paise`** is enforced
  inside the write transaction and returns 422 when violated.
- **Expenses are never hard deleted**; `deleted_at` is set and balances
  recompute.
- Types flow one way: Pydantic models to OpenAPI to TypeScript. If a request or
  response shape changes, run `npm run types`.

## Notes on dependencies

`passlib` is not used. It is unmaintained, imports the stdlib `crypt` module
that Python 3.13 removed, and its bcrypt backend detection breaks against
bcrypt 5.x. `app/core/security.py` calls `bcrypt` directly and signs its own
HS256 tokens with `hmac` and `hashlib`.
"# SplitFast" 
