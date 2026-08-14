.PHONY: dev server client install types test test-server test-client fonts migrate revision seed

ifeq ($(OS),Windows_NT)
VENV_BIN := .venv/Scripts
PYEXE := python.exe
else
VENV_BIN := .venv/bin
PYEXE := python
endif

PY := server/$(VENV_BIN)/$(PYEXE)
SERVER_PY := $(VENV_BIN)/$(PYEXE)

dev:
	node scripts/dev.mjs

server:
	cd server && $(SERVER_PY) -m uvicorn app.main:app --reload --port 8000

client:
	cd client && npm run dev

install:
	python -m venv server/.venv
	$(PY) -m pip install -r server/requirements-dev.txt
	cd client && npm install

migrate:
	cd server && $(SERVER_PY) -m alembic upgrade head

revision:
	cd server && $(SERVER_PY) -m alembic revision --autogenerate -m "$(M)"

types:
	$(PY) server/scripts/export_openapi.py openapi.json
	cd client && npx openapi-typescript ../openapi.json -o src/api/types.ts

test: test-server test-client

test-client:
	cd client && npm run test -- --run

test-server:
	cd server && $(SERVER_PY) -m pytest -q

fonts:
	node scripts/fetch-fonts.mjs

seed:
	$(PY) server/scripts/seed_demo.py
