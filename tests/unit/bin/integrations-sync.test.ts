/**
 * Exercises `bin/integrations-sync.sh` against isolated temp projects: a fake
 * integrations checkout with its own git branch and build and a temp harness
 * root with its own node_modules, so the real copy and `.env.local` are never
 * touched.
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_SOURCE = join(REPO_ROOT, "bin", "integrations-sync.sh");
const EXPECTED_BRANCH = "fix/egress-embedded-ipv4";

function prepareRepo(branch = EXPECTED_BRANCH, name = "@decaf-ts/integrations"): string {
  const repo = mkdtempSync(join(tmpdir(), "integrations-sync-repo-"));
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({
      name,
      version: "1.8.1",
      type: "module",
      main: "lib/esm/index.js",
      files: ["lib", "dist", "README.md"],
      scripts: { "build:prod": "node build.mjs" },
    }),
    "utf8"
  );
  writeFileSync(
    join(repo, "build.mjs"),
    `import { mkdirSync, writeFileSync } from "node:fs";
if (process.env.BUILD_FAILS === "1") {
  mkdirSync("lib/esm", { recursive: true });
  writeFileSync("lib/esm/index.js", "export const broken = true;\\n");
  writeFileSync("dist-broken.txt", "partial\\n");
  console.error("build exploded for the test");
  process.exit(1);
}
if (process.env.BUILD_INCOMPLETE !== "1") {
  mkdirSync("lib/esm", { recursive: true });
  mkdirSync("dist", { recursive: true });
  writeFileSync("lib/esm/index.js", "export const built = true;\\n");
  writeFileSync("dist/index.js", "export const dist = true;\\n");
  writeFileSync("README.md", "# integrations\\n");
}
writeFileSync("not-published.txt", "private\\n");
`,
    "utf8"
  );
  writeFileSync(
    join(repo, ".gitignore"),
    "lib/\ndist/\nREADME.md\nnot-published.txt\ndist-broken.txt\n",
    "utf8"
  );
  const git = (args: string[]) => {
    const result = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
    if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  };
  git(["init", "-q", "-b", branch]);
  git(["config", "user.email", "test@example.test"]);
  git(["config", "user.name", "Test"]);
  git(["add", "package.json", "build.mjs", ".gitignore"]);
  git(["commit", "-q", "-m", "initial"]);
  return repo;
}

function prepareRoot(): { root: string; target: string } {
  const root = mkdtempSync(join(tmpdir(), "integrations-sync-root-"));
  mkdirSync(join(root, "bin"), { recursive: true });
  copyFileSync(SCRIPT_SOURCE, join(root, "bin", "integrations-sync.sh"));
  const target = join(root, "node_modules", "@decaf-ts", "integrations");
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, "stale.js"), "old\n", "utf8");
  return { root, target };
}

function run(root: string, env: Record<string, string | undefined> = {}) {
  const base = { ...process.env };
  delete base.DECAF_INTEGRATIONS_DIR;
  delete base.DECAF_INTEGRATIONS_BRANCH;
  delete base.DECAF_INTEGRATIONS_SYNC_RESOLVE_ONLY;
  delete base.BUILD_INCOMPLETE;
  delete base.BUILD_FAILS;
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...base, ...env })) {
    if (value !== undefined) merged[key] = value;
  }
  return spawnSync("bash", [join(root, "bin", "integrations-sync.sh")], {
    cwd: root,
    env: merged,
    encoding: "utf8",
    input: "",
  });
}

describe("integrations-sync.sh", () => {
  it("builds with build:prod and replaces the target with exactly the published files", () => {
    const repo = prepareRepo();
    const { root, target } = prepareRoot();

    const result = run(root, { DECAF_INTEGRATIONS_DIR: repo });

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("Restart the harness server");
    const shortCommit = spawnSync("git", ["-C", repo, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout.trim();
    expect(result.stdout).toContain(`commit ${shortCommit}`);
    expect(result.stderr).not.toContain("uncommitted changes");
    expect(existsSync(join(target, "lib", "esm", "index.js"))).toBe(true);
    expect(existsSync(join(target, "dist", "index.js"))).toBe(true);
    expect(existsSync(join(target, "README.md"))).toBe(true);
    expect(existsSync(join(target, "package.json"))).toBe(true);
    expect(existsSync(join(target, "not-published.txt"))).toBe(false);
    expect(existsSync(join(target, "stale.js"))).toBe(false);
  });

  it("leaves the installed copy untouched when the build is incomplete", () => {
    const repo = prepareRepo();
    const { root, target } = prepareRoot();

    const result = run(root, {
      DECAF_INTEGRATIONS_DIR: repo,
      BUILD_INCOMPLETE: "1",
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("refusing to sync");
    expect(existsSync(join(target, "stale.js"))).toBe(true);
    expect(existsSync(join(target, "lib"))).toBe(false);
  });

  it("leaves the installed copy untouched when the build fails and names npm ci", () => {
    const repo = prepareRepo();
    const { root, target } = prepareRoot();

    const result = run(root, { DECAF_INTEGRATIONS_DIR: repo, BUILD_FAILS: "1" });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("npm run build:prod failed");
    expect(result.stderr).toContain("npm ci");
    expect(result.stderr).toContain("lock file");
    expect(existsSync(join(target, "stale.js"))).toBe(true);
    expect(existsSync(join(target, "lib"))).toBe(false);
    expect(existsSync(join(target, "dist-broken.txt"))).toBe(false);
  });

  it.each(["node_modules", "@decaf-ts"])("refuses a linked parent folder (%s) instead of replacing another checkout", (linked) => {
    const repo = prepareRepo();
    const { root } = prepareRoot();
    const other = mkdtempSync(join(tmpdir(), "integrations-sync-other-"));
    const otherScope = join(other, "@decaf-ts");
    mkdirSync(join(otherScope, "integrations"), { recursive: true });
    writeFileSync(join(otherScope, "integrations", "keep.js"), "keep\n", "utf8");
    if (linked === "node_modules") {
      spawnSync("rm", ["-r", join(root, "node_modules")]);
      symlinkSync(other, join(root, "node_modules"));
    } else {
      spawnSync("rm", ["-r", join(root, "node_modules", "@decaf-ts")]);
      symlinkSync(otherScope, join(root, "node_modules", "@decaf-ts"));
    }

    const result = run(root, { DECAF_INTEGRATIONS_DIR: repo });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("refusing to sync");
    expect(result.stderr).toContain("link");
    expect(existsSync(join(otherScope, "integrations", "keep.js"))).toBe(true);
    expect(existsSync(join(otherScope, "integrations", "lib"))).toBe(false);
  });

  it("warns when the checkout has uncommitted changes", () => {
    const repo = prepareRepo();
    const { root } = prepareRoot();
    writeFileSync(join(repo, "dirty.txt"), "not committed\n", "utf8");

    const result = run(root, { DECAF_INTEGRATIONS_DIR: repo });

    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain("uncommitted changes");
  });

  it("refuses a checkout whose package.json is not @decaf-ts/integrations", () => {
    const repo = prepareRepo(EXPECTED_BRANCH, "not-integrations");
    const { root, target } = prepareRoot();

    const result = run(root, { DECAF_INTEGRATIONS_DIR: repo });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("@decaf-ts/integrations");
    expect(existsSync(join(target, "stale.js"))).toBe(true);
  });

  it("never prints the other keys of .env.local", () => {
    const repo = prepareRepo();
    const { root } = prepareRoot();
    const secrets = ["sentinel-integrations-secret-4e91", "sentinel-other-token-7c2a"];
    writeFileSync(
      join(root, ".env.local"),
      `# comment\nDECAF_INTEGRATIONS_DIR="${repo}"\nOTHER_TOKEN=${secrets[1]}\nDECAF_INTEGRATIONS_SECRET=${secrets[0]}\n`,
      "utf8"
    );

    const resolved = run(root, { DECAF_INTEGRATIONS_SYNC_RESOLVE_ONLY: "1" });
    expect(resolved.status, resolved.stderr).toBe(0);
    expect(resolved.stdout.trim()).toBe(repo);
    for (const secret of secrets) {
      expect(resolved.stdout + resolved.stderr).not.toContain(secret);
    }

    const synced = run(root);
    expect(synced.status, synced.stderr).toBe(0);
    for (const secret of secrets) {
      expect(synced.stdout + synced.stderr).not.toContain(secret);
    }
    expect(readFileSync(join(root, ".env.local"), "utf8")).toContain(`OTHER_TOKEN=${secrets[1]}`);
  });

  it("stops on another branch and accepts DECAF_INTEGRATIONS_BRANCH", () => {
    const repo = prepareRepo("other-branch");
    const { root, target } = prepareRoot();

    const refused = run(root, { DECAF_INTEGRATIONS_DIR: repo });
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toContain("other-branch");
    expect(refused.stderr).toContain(EXPECTED_BRANCH);
    expect(refused.stderr).toContain("git -C");
    expect(existsSync(join(target, "stale.js"))).toBe(true);

    const allowed = run(root, {
      DECAF_INTEGRATIONS_DIR: repo,
      DECAF_INTEGRATIONS_BRANCH: "other-branch",
    });
    expect(allowed.status, allowed.stderr).toBe(0);
    expect(existsSync(join(target, "lib", "esm", "index.js"))).toBe(true);
  });

  it("refuses a symlink target instead of writing through it", () => {
    const repo = prepareRepo();
    const { root, target } = prepareRoot();
    const outside = mkdtempSync(join(tmpdir(), "integrations-sync-outside-"));
    mkdirSync(join(root, "node_modules", "@decaf-ts"), { recursive: true });
    spawnSync("rm", ["-r", target]);
    symlinkSync(outside, target);

    const result = run(root, { DECAF_INTEGRATIONS_DIR: repo });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("symlink");
    expect(existsSync(join(outside, "lib"))).toBe(false);
  });

  it("reads the path from .env.local when the environment has none", () => {
    const repo = prepareRepo();
    const { root } = prepareRoot();
    writeFileSync(join(root, ".env.local"), `DECAF_INTEGRATIONS_DIR="${repo}"\n`, "utf8");

    const resolved = run(root, { DECAF_INTEGRATIONS_SYNC_RESOLVE_ONLY: "1" });
    expect(resolved.status, resolved.stderr).toBe(0);
    expect(resolved.stdout.trim()).toBe(repo);

    const synced = run(root);
    expect(synced.status, synced.stderr).toBe(0);
    expect(existsSync(join(root, "node_modules", "@decaf-ts", "integrations", "lib", "esm", "index.js"))).toBe(true);
  });

  it("fails with a clear message on a non-terminal without a path", () => {
    const { root } = prepareRoot();

    const result = run(root);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("DECAF_INTEGRATIONS_DIR is not set");
    expect(existsSync(join(root, ".env.local"))).toBe(false);
    expect(readFileSync(join(root, "node_modules", "@decaf-ts", "integrations", "stale.js"), "utf8")).toBe("old\n");
  });
});
