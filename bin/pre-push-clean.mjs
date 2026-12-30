#!/usr/bin/env node
/**
 * pre-push cleanup for the harness repo: runs the light clean of
 * `bin/clean.mjs` (Playwright folders, logs, temporary test folders and
 * desktop intermediates; never `workdocs/**`, `dist`, `.angular`, `coverage`,
 * `node_modules` or a versioned file). It never blocks a push and never takes
 * long: the child is stopped after {@link TIME_LIMIT_MS}, and any failure or
 * timeout only warns and exits 0.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Maximum time the pre-push light clean may take. */
export const TIME_LIMIT_MS = 10_000;

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = process.env.HARNESS_CLEAN_ROOT || path.resolve(scriptDir, "..");
  try {
    const child = spawnSync(process.execPath, [path.join(scriptDir, "clean.mjs"), "--light"], {
      cwd: rootDir,
      encoding: "utf8",
      timeout: TIME_LIMIT_MS,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, HARNESS_CLEAN_ROOT: rootDir },
    });
    if (child.stdout) process.stdout.write(child.stdout);
    if (child.error) {
      const reason =
        child.error.code === "ETIMEDOUT"
          ? `light clean stopped after ${TIME_LIMIT_MS} ms`
          : `cleanup failed: ${child.error.message}`;
      process.stdout.write(`[pre-push-clean] WARNING: ${reason}\n`);
    } else if (child.status !== 0) {
      const detail = (child.stderr || "").trim();
      process.stdout.write(
        `[pre-push-clean] WARNING: cleanup exited ${child.status}${detail ? `: ${detail}` : ""}\n`
      );
    }
  } catch (error) {
    process.stdout.write(
      `[pre-push-clean] WARNING: cleanup failed: ${error?.message ?? error}\n`
    );
  }
  process.exit(0);
}
