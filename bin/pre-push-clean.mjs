#!/usr/bin/env node
/**
 * pre-push cleanup for the harness repo: removes only Playwright temp folders
 * at the repository root. Never touches `workdocs/reports/**` (kept as
 * history) or build/dependency folders (`dist`, `.angular`, `coverage`,
 * `node_modules`). Never blocks a push: any failure warns and exits 0.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Temporary folders removed at the repository root when present. */
export const TEMP_DIRECTORIES = [
  ".playwright-cli",
  ".playwright-mcp",
  "playwright-report",
  "test-results",
  "blob-report",
];

/** Remove the temp folders under `rootDir`; never throws, never exits. */
export function cleanTemporaryFolders(rootDir) {
  const removed = [];
  const failed = [];

  for (const directory of TEMP_DIRECTORIES) {
    const target = path.join(rootDir, directory);
    try {
      if (!fs.existsSync(target)) continue;
      fs.rmSync(target, { recursive: true, force: true });
      removed.push(directory);
      process.stdout.write(`[pre-push-clean] removed ${directory}\n`);
    } catch (error) {
      failed.push(directory);
      process.stdout.write(
        `[pre-push-clean] WARNING: could not remove ${directory}: ${error?.message ?? error}\n`,
      );
    }
  }

  process.stdout.write(
    `[pre-push-clean] done: removed ${removed.length} folder(s), ${failed.length} failed.\n`,
  );
  return { removed, failed };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = process.env.HARNESS_CLEAN_ROOT || path.resolve(scriptDir, "..");
  try {
    cleanTemporaryFolders(rootDir);
  } catch (error) {
    process.stdout.write(
      `[pre-push-clean] WARNING: cleanup failed: ${error?.message ?? error}\n`,
    );
  }
  process.exit(0);
}
