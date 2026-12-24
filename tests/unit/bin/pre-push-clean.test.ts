/**
 * Exercises `bin/pre-push-clean.mjs` against an isolated temp root: only the
 * five Playwright temp folders are removed; `workdocs/reports/**` and `dist`
 * stay untouched, and a second run is a no-op exiting 0.
 */
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_PATH = join(REPO_ROOT, "bin", "pre-push-clean.mjs");
const requireCjs = createRequire(__filename);
const { TEMP_DIRECTORIES } = requireCjs(SCRIPT_PATH) as {
  TEMP_DIRECTORIES: string[];
};

const EXPECTED_FOLDERS = [
  ".playwright-cli",
  ".playwright-mcp",
  "playwright-report",
  "test-results",
  "blob-report",
];

function run(root: string) {
  return spawnSync(process.execPath, [SCRIPT_PATH], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: { ...process.env, HARNESS_CLEAN_ROOT: root },
  });
}

describe("pre-push-clean.mjs", () => {
  it("exports the five temporary root folders", () => {
    expect(TEMP_DIRECTORIES).toEqual(EXPECTED_FOLDERS);
  });

  it("removes only the Playwright temp folders and keeps reports and dist", () => {
    const root = mkdtempSync(join(tmpdir(), "pre-push-clean-"));
    for (const folder of EXPECTED_FOLDERS) {
      mkdirSync(join(root, folder), { recursive: true });
      writeFileSync(join(root, folder, "junk.txt"), "junk\n", "utf8");
    }
    mkdirSync(join(root, "workdocs", "reports", "screenshots"), { recursive: true });
    writeFileSync(join(root, "workdocs", "reports", "screenshots", "keep.png"), "png", "utf8");
    mkdirSync(join(root, "dist"), { recursive: true });
    writeFileSync(join(root, "dist", "x"), "x", "utf8");

    const first = run(root);
    expect(first.status).toBe(0);
    for (const folder of EXPECTED_FOLDERS) {
      expect(existsSync(join(root, folder))).toBe(false);
      expect(first.stdout).toContain(`removed ${folder}`);
    }
    expect(existsSync(join(root, "workdocs", "reports", "screenshots", "keep.png"))).toBe(true);
    expect(existsSync(join(root, "dist", "x"))).toBe(true);
    expect(first.stdout).toContain("removed 5 folder(s), 0 failed.");

    const second = run(root);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain("removed 0 folder(s), 0 failed.");
    expect(existsSync(join(root, "workdocs", "reports", "screenshots", "keep.png"))).toBe(true);
    expect(existsSync(join(root, "dist", "x"))).toBe(true);
  });
});
