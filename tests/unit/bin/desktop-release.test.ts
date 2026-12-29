/**
 * Exercises `bin/desktop-release.mjs`: the release runs the build steps in
 * order, stops at the first failure naming the step, refuses to start with a
 * missing command instead of installing it, and prints the `.deb` path last.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_PATH = join(REPO_ROOT, "bin", "desktop-release.mjs");

interface ReleaseModule {
  RELEASE_STEPS: readonly string[];
  REQUIRED_COMMANDS: readonly string[];
  commandExists: (name: string, pathValue?: string) => boolean;
  missingRequirements: (root: string, hasCommand?: (name: string) => boolean) => string[];
  releaseDebPath: (root: string) => string;
  runRelease: (options?: {
    root?: string;
    steps?: readonly string[];
    runStep?: (name: string, root: string) => { status: number | null; error?: Error };
    missing?: string[];
    out?: (line: string) => void;
    err?: (line: string) => void;
  }) => { status: number; failedStep?: string; deb?: string; ran: string[] };
}

const fixtures: string[] = [];

afterEach(() => {
  while (fixtures.length > 0) rmSync(fixtures.pop()!, { recursive: true, force: true });
});

function fixture(version = "1.2.3"): string {
  const root = mkdtempSync(join(tmpdir(), "desktop-release-test-"));
  fixtures.push(root);
  mkdirSync(join(root, "desktop"), { recursive: true });
  mkdirSync(join(root, "node_modules", ".bin"), { recursive: true });
  writeFileSync(join(root, "node_modules", ".bin", "ng"), "", "utf8");
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "fixture", version }), "utf8");
  return root;
}

async function load(): Promise<ReleaseModule> {
  return (await import(pathToFileURL(SCRIPT_PATH).href)) as ReleaseModule;
}

describe("bin/desktop-release.mjs", () => {
  it("runs the build steps up to the .deb in order", async () => {
    const release = await load();
    expect(release.RELEASE_STEPS).toEqual([
      "build",
      "build:plugins",
      "build:client",
      "desktop:pack",
      "desktop:deb",
    ]);
    const root = fixture();
    const ran: string[] = [];
    const out: string[] = [];
    const deb = release.releaseDebPath(root);
    const result = release.runRelease({
      root,
      missing: [],
      out: (line) => out.push(line),
      err: (line) => out.push(line),
      runStep: (name) => {
        ran.push(name);
        if (name === "desktop:deb") writeFileSync(deb, "deb", "utf8");
        return { status: 0 };
      },
    });
    expect(ran).toEqual([...release.RELEASE_STEPS]);
    expect(result.status).toBe(0);
    expect(result.deb).toBe(deb);
    expect(out[out.length - 1]).toContain(deb);
  });

  it("stops at the first failing step and names it", async () => {
    const release = await load();
    const root = fixture();
    const ran: string[] = [];
    const err: string[] = [];
    const out: string[] = [];
    const result = release.runRelease({
      root,
      missing: [],
      out: (line) => out.push(line),
      err: (line) => err.push(line),
      runStep: (name) => {
        ran.push(name);
        return { status: name === "build:plugins" ? 2 : 0 };
      },
    });
    expect(ran).toEqual(["build", "build:plugins"]);
    expect(result.status).toBe(2);
    expect(result.failedStep).toBe("build:plugins");
    expect(err.join("\n")).toContain('step "build:plugins" failed');
    expect(out.some((line) => line.includes("built "))).toBe(false);
  });

  it("reports a missing command before running any step", async () => {
    const release = await load();
    const root = fixture();
    const missing = release.missingRequirements(root, (name) => name !== "cargo");
    expect(missing).toEqual(["missing command: cargo"]);
    const err: string[] = [];
    const ran: string[] = [];
    const result = release.runRelease({
      root,
      missing: ["missing command: cargo"],
      out: () => undefined,
      err: (line) => err.push(line),
      runStep: (name) => {
        ran.push(name);
        return { status: 0 };
      },
    });
    expect(result.status).toBe(1);
    expect(ran).toEqual([]);
    expect(err.join("\n")).toContain("missing command: cargo");
  });

  it("reports missing node_modules without installing them", async () => {
    const release = await load();
    const root = mkdtempSync(join(tmpdir(), "desktop-release-test-"));
    fixtures.push(root);
    const missing = release.missingRequirements(root, () => true);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain("missing node_modules");
  });

  it("fails at preflight when the PATH lacks a required command", () => {
    const emptyBin = mkdtempSync(join(tmpdir(), "desktop-release-empty-"));
    fixtures.push(emptyBin);
    const result = spawnSync(process.execPath, [SCRIPT_PATH], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      env: { ...process.env, PATH: emptyBin },
    });
    expect(result.status).toBe(1);
    for (const name of ["cargo", "dpkg-deb", "tar"]) {
      expect(result.stderr).toContain(`missing command: ${name}`);
    }
    expect(result.stderr).toContain("nothing was run");
    expect(result.stdout).not.toContain("step 1/");
  });
});
