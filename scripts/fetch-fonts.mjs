// Downloads Inter as woff2 into client/public/fonts so the app self-hosts it.
// @fontsource/inter is not an approved dependency, and a CDN <link> would not
// be self-hosting.
import { mkdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { clientDir } from "./venv.mjs";

const targetDir = join(clientDir, "public", "fonts");

// Variable woff2 from the Inter release, pinned so a rebuild is reproducible.
const FILES = [
  {
    name: "InterVariable.woff2",
    url: "https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.1.0/files/inter-latin-wght-normal.woff2",
  },
];

async function download({ name, url }) {
  const destination = join(targetDir, name);
  if (existsSync(destination) && statSync(destination).size > 10_000) {
    console.log(`${name} already present, skipping`);
    return true;
  }

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < 10_000) throw new Error(`suspiciously small (${bytes.length} bytes)`);
    writeFileSync(destination, bytes);
    console.log(`${name} (${(bytes.length / 1024).toFixed(0)} KB)`);
    return true;
  } catch (error) {
    console.error(`could not fetch ${name}: ${error.message}`);
    return false;
  }
}

mkdirSync(targetDir, { recursive: true });

const results = await Promise.all(FILES.map(download));
if (results.some((ok) => !ok)) {
  console.error(
    "\nInter was not downloaded. The app still runs: the @font-face rule has a\n" +
      "system-ui fallback, so text renders in the platform sans instead.",
  );
  process.exit(1);
}
