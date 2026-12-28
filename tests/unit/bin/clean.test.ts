/**
 * Exercises `bin/clean.mjs` against made-up repository and temporary roots:
 * the list is ignored by git, `--dry-run` lists sizes, light and heavy outputs
 * go, installers survive (bundle installers move to `desktop/`), versioned
 * files and links outside are not touched, and only old, idle system-temp
 * folders of our prefixes are removed.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const CLEAN_SCRIPT = join(REPO_ROOT, "bin", "clean.mjs");

interface Fixture {
  base: string;
  root: string;
  tempRoot: string;
}

const fixtures: string[] = [];
const children: ReturnType<typeof spawn>[] = [];

afterEach(() => {
  while (children.length > 0) {
    const child = children.pop();
    if (child && child.exitCode === null) child.kill("SIGKILL");
  }
  while (fixtures.length > 0) rmSync(fixtures.pop()!, { recursive: true, force: true });
});

function fixture(): Fixture {
  const base = mkdtempSync(join(tmpdir(), "clean-test-"));
  fixtures.push(base);
  const root = join(base, "root");
  const tempRoot = join(base, "tmp");
  mkdirSync(join(root, "desktop"), { recursive: true });
  mkdirSync(tempRoot, { recursive: true });
  return { base, root, tempRoot };
}

function runClean(fx: Fixture, args: string[] = []) {
  return spawnSync(process.execPath, [CLEAN_SCRIPT, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      HARNESS_CLEAN_ROOT: fx.root,
      HARNESS_CLEAN_TMP: fx.tempRoot,
    },
  });
}

function put(path: string, content = "x"): string {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content, "utf8");
  return path;
}

describe("bin/clean.mjs", () => {
  it("keeps the repository list ignored by git", async () => {
    const { CLEAN } = (await import(pathToFileURL(CLEAN_SCRIPT).href)) as {
      CLEAN: { light: { paths: string[] }; heavy: { paths: string[] } };
    };
    const patterns = [...CLEAN.light.paths, ...CLEAN.heavy.paths];
    for (const pattern of patterns) {
      const expanded = pattern.replace(/\*/g, "x");
      const representative = pattern === "*.log" ? expanded : `${expanded}/placeholder`;
      const result = spawnSync(
        "git",
        ["check-ignore", "--no-index", "-q", "--", representative],
        { cwd: REPO_ROOT, encoding: "utf8" }
      );
      expect(result.status, `${pattern} (${representative}) is not ignored by git`).toBe(0);
    }
  });

  it("--dry-run lists entries with sizes and removes nothing", () => {
    const fx = fixture();
    put(join(fx.root, "coverage", "report.txt"), "a".repeat(2048));
    put(join(fx.root, ".playwright-cli", "console.log"), "log");
    put(join(fx.root, "desktop", "pack", "pack.json"), "{}");

    const result = runClean(fx, ["--dry-run"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("would remove coverage");
    expect(result.stdout).toContain("would remove .playwright-cli");
    expect(result.stdout).toContain("would remove desktop/pack");
    expect(result.stdout).toContain("would be freed");
    expect(result.stdout).toMatch(/\d+(\.\d+)? (B|KB|MB|GB)/);
    expect(existsSync(join(fx.root, "coverage", "report.txt"))).toBe(true);
    expect(existsSync(join(fx.root, "desktop", "pack"))).toBe(true);
  });

  it("removes only the light outputs and never forbidden files", () => {
    const fx = fixture();
    const gone = [
      "x.log",
      "logs/old.log",
      ".playwright-cli/a",
      ".playwright-mcp/a",
      "playwright-report/a",
      "test-results/a",
      "blob-report/a",
      "coverage/a",
      ".tmp-123/a",
      ".reset-guard-123",
      ".creator-scaffold-x/a",
      ".harness-creator-x/a",
      "chromium/a",
      "desktop/pack/a",
      "desktop/splash/dist/a",
      "desktop/src-tauri/target/deb-stage/a",
      "desktop/.cache/smoke.abc/a",
      "desktop/.cache/minimal-bus.abc",
      "desktop/.cache/registry-extract-x/a",
      "desktop/.cache/bwrap-extract-x/a",
      "desktop/.cache/pack-lock-x/a",
    ];
    for (const rel of gone) put(join(fx.root, rel));
    const kept = [
      "workdocs/reports/keep.txt",
      "node_modules/keep/a",
      "angular-lib/keep/a",
      "lib/keep/a",
      "dist/keep/a",
      "graphify-out/a",
      ".codegraph/a",
      ".harness/data/a",
      ".env.test",
      "desktop/decaf-harness_1_amd64.deb",
      "desktop/.cache/keep.bin",
    ];
    for (const rel of kept) put(join(fx.root, rel));

    const result = runClean(fx, ["--light"]);

    expect(result.status).toBe(0);
    for (const rel of gone) {
      expect(existsSync(join(fx.root, rel)), `${rel} should be removed`).toBe(false);
    }
    for (const rel of kept) {
      expect(existsSync(join(fx.root, rel)), `${rel} should stay`).toBe(true);
    }
  });

  it("keeps installers and moves bundle installers to desktop before removing heavy outputs", () => {
    const fx = fixture();
    put(join(fx.root, "desktop", "decaf-harness_1_amd64.deb"), "installed");
    put(join(fx.root, "desktop", "src-tauri", "target", "release", "decaf-harness"), "bin");
    put(
      join(fx.root, "desktop", "src-tauri", "target", "release", "bundle", "deb", "decaf-harness_2_amd64.deb"),
      "bundle-deb"
    );
    put(
      join(fx.root, "desktop", "src-tauri", "target", "release", "bundle", "nsis", "setup.exe"),
      "bundle-exe"
    );
    put(
      join(fx.root, "desktop", "src-tauri", "target", "release", "bundle", "msi", "setup.msi"),
      "bundle-msi"
    );
    put(join(fx.root, "desktop", ".cache", "node.tar.xz"), "cache");
    put(join(fx.root, ".angular", "a"), "cache");
    put(join(fx.root, "src", "frontend", ".angular", "a"), "cache");

    const result = runClean(fx);

    expect(result.status).toBe(0);
    expect(existsSync(join(fx.root, "desktop", "src-tauri", "target"))).toBe(false);
    expect(existsSync(join(fx.root, "desktop", ".cache"))).toBe(false);
    expect(existsSync(join(fx.root, ".angular"))).toBe(false);
    expect(existsSync(join(fx.root, "src", "frontend", ".angular"))).toBe(false);
    expect(existsSync(join(fx.root, "desktop", "decaf-harness_1_amd64.deb"))).toBe(true);
    expect(existsSync(join(fx.root, "desktop", "decaf-harness_2_amd64.deb"))).toBe(true);
    expect(existsSync(join(fx.root, "desktop", "setup.exe"))).toBe(true);
    expect(existsSync(join(fx.root, "desktop", "setup.msi"))).toBe(true);
    expect(result.stdout).toContain("kept installer desktop/decaf-harness_2_amd64.deb");
  });

  it("does not touch versioned files or links that point outside", () => {
    const fx = fixture();
    put(join(fx.root, "logs", "tracked.txt"), "versioned");
    const init = spawnSync("git", ["init", "-q", fx.root], { encoding: "utf8" });
    expect(init.status, init.stderr).toBe(0);
    const add = spawnSync("git", ["-C", fx.root, "add", "-f", "logs/tracked.txt"], {
      encoding: "utf8",
    });
    expect(add.status, add.stderr).toBe(0);

    const outside = join(fx.base, "outside");
    mkdirSync(outside, { recursive: true });
    put(join(outside, "secret.txt"), "outside");
    symlinkSync(outside, join(fx.root, "chromium"));

    const result = runClean(fx, ["--light"]);

    expect(result.status).toBe(0);
    expect(existsSync(join(fx.root, "logs", "tracked.txt"))).toBe(true);
    expect(existsSync(join(outside, "secret.txt"))).toBe(true);
    expect(existsSync(join(fx.root, "chromium"))).toBe(true);
    expect(result.stdout).toContain("kept logs (versioned)");
    expect(result.stdout).toContain("kept chromium (symbolic link)");
  });

  it("removes old system-temp folders of our prefixes and keeps young, foreign or busy ones", async () => {
    const fx = fixture();
    const old = (name: string) => {
      const path = join(fx.tempRoot, name);
      mkdirSync(path, { recursive: true });
      const past = new Date(Date.now() - 2 * 60 * 60 * 1000);
      utimesSync(path, past, past);
      return path;
    };
    const ownOld = old("harness-old-abc");
    const foreign = old("other-project-old");
    const young = join(fx.tempRoot, "harness-young-abc");
    mkdirSync(young, { recursive: true });
    const busy = old("harness-busy-abc");
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
      cwd: busy,
      stdio: "ignore",
    });
    children.push(child);
    await new Promise<void>((resolveSpawn) => child.once("spawn", () => resolveSpawn()));

    const result = runClean(fx, ["--light"]);

    expect(result.status).toBe(0);
    expect(existsSync(ownOld)).toBe(false);
    expect(existsSync(foreign)).toBe(true);
    expect(existsSync(young)).toBe(true);
    if (process.platform === "linux") expect(existsSync(busy)).toBe(true);
    expect(result.stdout).toContain("removed");
  });
});
