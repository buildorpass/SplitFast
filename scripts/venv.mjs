import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const isWindows = process.platform === "win32";
export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const serverDir = join(root, "server");
export const clientDir = join(root, "client");

export function venvPython() {
  const exe = join(
    serverDir,
    ".venv",
    isWindows ? "Scripts" : "bin",
    isWindows ? "python.exe" : "python",
  );
  if (!existsSync(exe)) {
    console.error(
      `No virtualenv at ${exe}\nRun: python -m venv server/.venv, then install server/requirements-dev.txt`,
    );
    process.exit(1);
  }
  return exe;
}
