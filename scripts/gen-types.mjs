// Dumps the FastAPI OpenAPI schema, then regenerates client/src/api/types.ts.
// The client never hand-writes a type that mirrors a Pydantic model.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { clientDir, root, serverDir, venvPython } from "./venv.mjs";

const schemaPath = join(root, "openapi.json");
const outputPath = join(clientDir, "src", "api", "types.ts");

const exported = spawnSync(venvPython(), [join("scripts", "export_openapi.py"), schemaPath], {
  cwd: serverDir,
  stdio: "inherit",
});
if (exported.status !== 0) process.exit(exported.status ?? 1);

mkdirSync(join(clientDir, "src", "api"), { recursive: true });

// Run the CLI through node rather than npx: the repo path contains a space, and
// a shell-quoted npx invocation splits it into two arguments.
const cli = join(clientDir, "node_modules", "openapi-typescript", "bin", "cli.js");
if (!existsSync(cli)) {
  console.error("openapi-typescript is not installed. Run: cd client && npm install");
  process.exit(1);
}

const generated = spawnSync(process.execPath, [cli, schemaPath, "-o", outputPath], {
  cwd: clientDir,
  stdio: "inherit",
});
process.exit(generated.status ?? 1);
