// Runs the venv interpreter from /server with whatever args it is given.
import { spawnSync } from "node:child_process";
import { serverDir, venvPython } from "./venv.mjs";

const result = spawnSync(venvPython(), process.argv.slice(2), {
  cwd: serverDir,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
