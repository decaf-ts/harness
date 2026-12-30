/**
 * Exercises `bin/check-decaf-packages.cjs` in a temporary repository: a
 * workspace glob, the required `@decaf-ts/ui-decorators` copy and the links
 * under test. The script is copied into the temp root, so its `root` is there.
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_SOURCE = join(REPO_ROOT, "bin", "check-decaf-packages.cjs");

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop() as string, { recursive: true, force: true });
});

/** Build a temp repository with the script, a workspace glob and the required decorators package. */
function prepareProject(): string {
  const dir = mkdtempSync(join(tmpdir(), "check-decaf-packages-test-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"), { recursive: true });
  copyFileSync(SCRIPT_SOURCE, join(dir, "bin", "check-decaf-packages.cjs"));
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "fixture", private: true, workspaces: ["plugins/*"] }),
    "utf8",
  );
  mkdirSync(join(dir, "plugins"), { recursive: true });
  const decorators = join(dir, "node_modules", "@decaf-ts", "ui-decorators");
  mkdirSync(decorators, { recursive: true });
  writeFileSync(
    join(decorators, "package.json"),
    JSON.stringify({ name: "@decaf-ts/ui-decorators", version: "1.0.0" }),
    "utf8",
  );
  return dir;
}

/** Run the copied script from the temp root. */
function runCheck(dir: string, args: string[] = []) {
  const base = { ...process.env };
  delete base.CHECK_DEPS_STRICT;
  return spawnSync(
    process.execPath,
    [join(dir, "bin", "check-decaf-packages.cjs"), ...args],
    { cwd: dir, encoding: "utf8", env: base },
  );
}

describe("check-decaf-packages.cjs", () => {
  it("lets the start go on with the link of a workspace that is gone", () => {
    const dir = prepareProject();
    symlinkSync(
      "../../plugins/open-in-app",
      join(dir, "node_modules", "@decaf-ts", "harness-open-in-app"),
      "dir",
    );

    const result = runCheck(dir);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("@decaf-ts/harness-open-in-app");
    expect(result.stdout).toContain("npm install");
  });

  it("refuses a link to any other place that is gone", () => {
    const dir = prepareProject();
    symlinkSync(
      "../../vendor/gone",
      join(dir, "node_modules", "@decaf-ts", "harness-gone"),
      "dir",
    );

    const result = runCheck(dir);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("@decaf-ts/harness-gone");
  });

  it("refuses it in strict mode", () => {
    const dir = prepareProject();
    symlinkSync(
      "../../plugins/open-in-app",
      join(dir, "node_modules", "@decaf-ts", "harness-open-in-app"),
      "dir",
    );

    const result = runCheck(dir, ["--strict"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("@decaf-ts/harness-open-in-app");
  });
});

