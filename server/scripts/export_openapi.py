"""Write the OpenAPI schema to a file without starting a server.

Creating the FastAPI app opens no connections, so importing it here is safe.
`make types` / `npm run types` calls this and then feeds the JSON to
openapi-typescript.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app  # noqa: E402  path set up above


def main() -> int:
    destination = Path(sys.argv[1] if len(sys.argv) > 1 else "openapi.json")
    schema = app.openapi()
    destination.write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {destination} ({len(schema['paths'])} paths)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
