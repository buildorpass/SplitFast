// Runs uvicorn --reload and vite together. Exists so the project is runnable on
// machines without GNU make; `make dev` delegates here too.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";

const venvPython = join(
  root,
  "server",
  ".venv",
  isWindows ? "Scripts" : "bin",
  isWindows ? "python.exe" : "python",
);

if (!existsSync(venvPython)) {
  console.error(
    `No virtualenv at ${venvPython}\nRun: python -m venv server/.venv && server/.venv/${isWindows ? "Scripts" : "bin"}/python -m pip install -r server/requirements-dev.txt`,
  );
  process.exit(1);
}

if (!existsSync(join(root, "client", "node_modules"))) {
  console.error("client/node_modules missing. Run: cd client && npm install");
  process.exit(1);
}

const palette = { server: "\x1b[36m", client: "\x1b[35m", reset: "\x1b[0m" };

const children = [];
let shuttingDown = false;

function start(name, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    shell: isWindows,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, FORCE_COLOR: "1" },
  });

  const prefix = `${palette[name]}[${name}]${palette.reset} `;
  const relay = (stream, sink) => {
    let buffered = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      buffered += chunk;
      const lines = buffered.split("\n");
      buffered = lines.pop() ?? "";
      for (const line of lines) sink.write(prefix + line + "\n");
    });
  };
  relay(child.stdout, process.stdout);
  relay(child.stderr, process.stderr);

  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    console.log(`${prefix}exited (${signal ?? code}); stopping the other process`);
    shutdown(code ?? 1);
  });

  children.push(child);
  return child;
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode !== null || child.killed) continue;
    if (isWindows) {
      spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  }
  setTimeout(() => process.exit(code), 300);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

start(
  "server",
  venvPython,
  ["-m", "uvicorn", "app.main:app", "--reload", "--port", "8000"],
  join(root, "server"),
);
start("client", isWindows ? "npm.cmd" : "npm", ["run", "dev"], join(root, "client"));
