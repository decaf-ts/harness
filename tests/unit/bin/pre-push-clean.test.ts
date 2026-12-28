/**
 * Exercises `bin/pre-push-clean.mjs` against an isolated temp root: it calls
 * the light clean of `bin/clean.mjs` (the Playwright folders among it), keeps
 * `workdocs/reports/**` and `dist`, limits its time and exits 0.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_PATH = join(REPO_ROOT, "bin", "pre-push-clean.mjs");
const CLEAN_PATH = join(REPO_ROOT, "bin", "clean.mjs");

const EXPECTED_FOLDERS = [
  ".playwright-cli",
  ".playwright-mcp",
  "playwright-report",
  "test-results",
  "blob-report",
];

const fixtures: string[] = [];

afterEach(() => {
  while (fixtures.length > 0) rmSync(fixtures.pop()!, { recursive: true, force: true });
});

function run(root: string, tempRoot: string) {
  return spawnSync(process.execPath, [SCRIPT_PATH], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: { ...process.env, HARNESS_CLEAN_ROOT: root, HARNESS_CLEAN_TMP: tempRoot },
  });
}

describe("pre-push-clean.mjs", () => {
  it("uses the Playwright folders of the light clean list and limits its time", async () => {
    const clean = (await import(pathToFileURL(CLEAN_PATH).href)) as {
      CLEAN: { light: { paths: string[] } };
    };
    for (const folder of EXPECTED_FOLDERS) {
      expect(clean.CLEAN.light.paths).toContain(folder);
    }
    const hook = (await import(pathToFileURL(SCRIPT_PATH).href)) as { TIME_LIMIT_MS: number };
    expect(hook.TIME_LIMIT_MS).toBeGreaterThan(0);
    expect(hook.TIME_LIMIT_MS).toBeLessThanOrEqual(15_000);
  });

  it("removes the Playwright temp folders and keeps reports and dist", () => {
    const base = mkdtempSync(join(tmpdir(), "pre-push-clean-"));
    fixtures.push(base);
    const root = join(base, "root");
    const tempRoot = join(base, "tmp");
    mkdirSync(root, { recursive: true });
    mkdirSync(tempRoot, { recursive: true });
    for (const folder of EXPECTED_FOLDERS) {
      mkdirSync(join(root, folder), { recursive: true });
      writeFileSync(join(root, folder, "junk.txt"), "junk\n", "utf8");
    }
    mkdirSync(join(root, "workdocs", "reports", "screenshots"), { recursive: true });
    writeFileSync(join(root, "workdocs", "reports", "screenshots", "keep.png"), "png", "utf8");
    mkdirSync(join(root, "dist"), { recursive: true });
    writeFileSync(join(root, "dist", "x"), "x", "utf8");

    const first = run(root, tempRoot);
    expect(first.status).toBe(0);
    for (const folder of EXPECTED_FOLDERS) {
      expect(existsSync(join(root, folder))).toBe(false);
      expect(first.stdout).toContain(`removed ${folder}`);
    }
    expect(existsSync(join(root, "workdocs", "reports", "screenshots", "keep.png"))).toBe(true);
    expect(existsSync(join(root, "dist", "x"))).toBe(true);

    const second = run(root, tempRoot);
    expect(second.status).toBe(0);
    expect(existsSync(join(root, "workdocs", "reports", "screenshots", "keep.png"))).toBe(true);
    expect(existsSync(join(root, "dist", "x"))).toBe(true);
  });
});
