// Dumps the FastAPI OpenAPI schema, then regenerates client/src/api/types.ts.
// The client never hand-writes a type that mirrors a Pydantic model.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { clientDir, isWindows, root, serverDir, venvPython } from "./venv.mjs";

const schemaPath = join(root, "openapi.json");

const exported = spawnSync(venvPython(), [join("scripts", "export_openapi.py"), schemaPath], {
  cwd: serverDir,
  stdio: "inherit",
});
if (exported.status !== 0) process.exit(exported.status ?? 1);

const generated = spawnSync(
  isWindows ? "npx.cmd" : "npx",
  ["openapi-typescript", schemaPath, "-o", join("src", "api", "types.ts")],
  { cwd: clientDir, stdio: "inherit", shell: isWindows },
);
process.exit(generated.status ?? 1);
