#!/usr/bin/env node
/**
 * Builds the production client page and stamps it with the content hash of
 * the sources it was built from.
 *
 * The hash is taken before `ng build` runs and written after it succeeds, so a
 * source saved while the build was running is not stamped as if it were in the
 * page; `desktop/scripts/pack.mjs` compares that hash with the present sources.
 */
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { clientSourceHash, writeClientStamp } from "./client-source-stamp.mjs";
import { generateSprite } from "./icons-sprite.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const sprite = generateSprite();
process.stdout.write(`icons sprite: ${sprite.kept} of ${sprite.total} icons\n`);
const hashBeforeBuild = clientSourceHash(ROOT);
const result = spawnSync(
  "ng",
  ["build", "--configuration", "production", "--output-path", "../../build/client"],
  { cwd: join(ROOT, "src", "frontend"), stdio: "inherit" }
);
if (result.error) {
  process.stderr.write(`build-client: could not start ng: ${result.error.message}\n`);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
const stamp = writeClientStamp(ROOT, hashBeforeBuild);
process.stdout.write(`stamped the client page: hash ${stamp.hash.slice(0, 12)}\n`);
