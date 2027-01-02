/**
 * @module harness/tests/unit/desktop/account-command.test
 * @summary The desktop pack carries the account command, and the script sets the password of the
 * desktop data folder from standard input.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it, afterAll } from "vitest";
import { writeClientStamp } from "../../../bin/client-source-stamp.mjs";
import { resolveDesktopDbFolder } from "../../../desktop/server/account.mjs";

const ROOT = resolve(__dirname, "../../..");
const PACK_SCRIPT = join(ROOT, "desktop", "scripts", "pack.mjs");

function runPack(root: string, out: string, cache: string, env = process.env): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [PACK_SCRIPT, "--root", root, "--out", out, "--cache", cache], {
    cwd: ROOT,
    encoding: "utf8",
    env,
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function write(file: string, content: string, mtimeMs: number): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  const when = new Date(mtimeMs);
  utimesSync(file, when, when);
}

function fixtureLock(version: string, pluginVersion: string): unknown {
  return {
    name: "@decaf-ts/harness",
    version,
    lockfileVersion: 3,
    requires: true,
    packages: {
      "": {
        name: "@decaf-ts/harness",
        version,
        workspaces: ["harness-plugin-sdk", "plugins/*"],
        dependencies: {
          "@anthropic-ai/claude-agent-sdk": "0.3.358",
          "@decaf-ts/for-os": "^1.2.1-0",
          "node-pty": "1.2.0-beta.19",
        },
      },
      "harness-plugin-sdk": {
        name: "@decaf-ts/harness-plugin-sdk",
        version: "0.5.0",
      },
      "plugins/demo": {
        name: "@decaf-ts/harness-demo",
        version: pluginVersion,
      },
      "node_modules/@decaf-ts/harness-demo": {
        resolved: "plugins/demo",
        link: true,
      },
    },
  };
}

interface Fixture {
  root: string;
  out: string;
  cache: string;
}

const fixtures: string[] = [];

function makeFixture(): Fixture {
  const root = mkdtempSync(join(tmpdir(), "harness-pack-fixture-"));
  fixtures.push(root);
  const out = join(root, "out");
  const cache = join(root, "cache");
  const base = Date.now() - 60_000;
  write(
    join(root, "package.json"),
    JSON.stringify({
      name: "@decaf-ts/harness",
      version: "0.5.0",
      type: "module",
      exports: {
        ".": { import: { default: "./lib/esm/index.js" } },
        "./shared": { import: { default: "./lib/esm/shared/index.js" } },
      },
      dependencies: {},
      engines: { node: ">=22.21.0" },
    }),
    base
  );
  write(join(root, "src/index.ts"), "export const root = 1;\n", base);
  write(join(root, "src/shared/index.ts"), "export const shared = 1;\n", base);
  write(join(root, "lib/esm/index.js"), "export const root = 1;\n", base + 1_000);
  write(join(root, "lib/esm/shared/index.js"), "export const shared = 1;\n", base + 1_000);
  write(
    join(root, "harness-plugin-sdk/package.json"),
    JSON.stringify({
      name: "@decaf-ts/harness-plugin-sdk",
      version: "0.5.0",
      type: "module",
      exports: { ".": "./lib/esm/index.js" },
      dependencies: {},
    }),
    base
  );
  write(join(root, "harness-plugin-sdk/src/index.ts"), "export const sdk = 1;\n", base);
  write(
    join(root, "harness-plugin-sdk/lib/esm/index.js"),
    "export const sdk = 1;\n",
    base + 1_000
  );
  write(
    join(root, "plugins/demo/package.json"),
    JSON.stringify({
      name: "@decaf-ts/harness-demo",
      version: "0.1.0",
      type: "module",
      main: "./dist/index.js",
      exports: { ".": "./dist/index.js", "./package.json": "./package.json" },
      decaf: { plugin: { apiVersion: 2, id: "demo", entry: "./dist/index.js" } },
      dependencies: {},
    }),
    base
  );
  write(join(root, "plugins/demo/src/index.ts"), "export const demo = 1;\n", base);
  write(join(root, "plugins/demo/src/shared/index.ts"), "export const shared = 1;\n", base);
  write(join(root, "plugins/demo/dist/index.js"), "export const demo = 1;\n", base + 1_000);
  write(join(root, "plugins/demo/dist/shared/index.js"), "export const shared = 1;\n", base + 1_000);
  write(join(root, "src/frontend/src/main.ts"), "export const page = 1;\n", base);
  write(join(root, "src/frontend/tsconfig.json"), "{}\n", base);
  write(join(root, "tsconfig.json"), "{}\n", base);
  write(
    join(root, "node_modules/@decaf-ts/for-angular/package.json"),
    JSON.stringify({ name: "@decaf-ts/for-angular", version: "1.7.2" }),
    base
  );
  write(
    join(root, "node_modules/@decaf-ts/for-angular/fesm2022/library.mjs"),
    "export const library = 1;\n",
    base
  );
  write(
    join(root, "build/client/browser/index.html"),
    "<!doctype html><html><body>fixture</body></html>\n",
    base + 2_000
  );
  write(join(root, "desktop/server/start.mjs"), "// fixture start\n", base);
  write(join(root, "desktop/server/account.mjs"), "// fixture account\n", base);
  write(
    join(root, "desktop/server/package-lock.json"),
    JSON.stringify(fixtureLock("0.5.0", "0.1.0"), null, 2),
    base
  );
  write(
    join(root, "desktop/runtime.json"),
    JSON.stringify({
      node: {
        version: "24.24.0",
        platform: "linux-x64",
        url: "https://example.invalid/node.tar.xz",
        file: "node.tar.xz",
        sha256: "0".repeat(64),
      },
      npm: { ciArgs: ["ci"] },
      bubblewrap: {
        version: "0.9.0-1ubuntu0.3",
        url: "https://example.invalid/bubblewrap.deb",
        file: "bubblewrap-test.deb",
        sha256: "f".repeat(64),
        binary: "usr/bin/bwrap",
        sources: [],
      },
    }),
    base
  );
  mkdirSync(cache, { recursive: true });
  writeClientStamp(root);
  return { root, out, cache };
}


function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function rewriteJson(file: string, update: (value: any) => void): void {
  const value = JSON.parse(readFileSync(file, "utf8"));
  update(value);
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function prepareValidBubblewrap(fixture: Fixture): NodeJS.ProcessEnv {
  const base = Date.now() - 60_000;
  const binDir = join(fixture.root, "fake-bin");
  const script = [
    "#!/bin/sh",
    'if [ "$1" = "-x" ]; then',
    '  mkdir -p "$3/usr/bin" "$3/usr/share/doc/bubblewrap"',
    '  printf "#!/bin/sh\\nexit 0\\n" > "$3/usr/bin/bwrap"',
    '  printf "Upstream-Name: bubblewrap\\n" > "$3/usr/share/doc/bubblewrap/copyright"',
    "fi",
    "",
  ].join("\n");
  write(join(binDir, "dpkg-deb"), script, base);
  chmodSync(join(binDir, "dpkg-deb"), 0o755);

  const deb = Buffer.from("fake bubblewrap package\n");
  writeFileSync(join(fixture.cache, "bubblewrap-test.deb"), deb);
  const origDir = mkdtempSync(join(tmpdir(), "harness-bwrap-orig-"));
  fixtures.push(origDir);
  write(
    join(origDir, "bubblewrap-0.9.0/COPYING"),
    "GNU LIBRARY GENERAL PUBLIC LICENSE\n",
    base
  );
  const origPath = join(fixture.cache, "bubblewrap_0.9.0.orig.tar.xz");
  const tarResult = spawnSync(
    "tar",
    ["-cJf", origPath, "-C", origDir, "bubblewrap-0.9.0"],
    { encoding: "utf8" }
  );
  if (tarResult.status !== 0) throw new Error(`tar -cJf failed: ${tarResult.stderr}`);
  const extraSources = [
    ["bubblewrap_0.9.0-1ubuntu0.3.debian.tar.xz", "debian source\n"],
    ["bubblewrap_0.9.0-1ubuntu0.3.dsc", "Source: bubblewrap\n"],
  ] as const;
  const sources = [
    {
      file: "bubblewrap_0.9.0.orig.tar.xz",
      url: "https://example.invalid/orig.tar.xz",
      sha256: sha256(readFileSync(origPath)),
    },
    ...extraSources.map(([file, content]) => {
      writeFileSync(join(fixture.cache, file), content);
      return {
        file,
        url: `https://example.invalid/${file}`,
        sha256: sha256(Buffer.from(content)),
      };
    }),
  ];
  rewriteJson(join(fixture.root, "desktop/runtime.json"), (runtimePins) => {
    runtimePins.bubblewrap = {
      version: "0.9.0-1ubuntu0.3",
      url: "https://example.invalid/bubblewrap-test.deb",
      file: "bubblewrap-test.deb",
      sha256: sha256(deb),
      binary: "usr/bin/bwrap",
      sources,
    };
  });
  return { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ""}` };
}


function runAccountScript(dataHome: string, home: string, password: string, extraArgs: string[] = ["--username", "owner"]) {
  return spawnSync(process.execPath, [join(ROOT, "desktop", "server", "account.mjs"), ...extraArgs], {
    cwd: ROOT,
    encoding: "utf8",
    input: `${password}\n`,
    env: {
      ...process.env,
      XDG_DATA_HOME: dataHome,
      HOME: home,
      HARNESS__AUTH__TOKEN: "must-not-be-used",
      PERSISTENCE__ROOT: join(home, "wrong-root"),
      LOGGING__LEVEL: "silent",
    },
  });
}

describe("desktop account command [C35]", () => {
  afterAll(() => {
    for (const fixture of fixtures.splice(0)) rmSync(fixture, { recursive: true, force: true });
  });

  it("[C35] the desktop pack list holds the password command", () => {
    const fixture = makeFixture();
    const env = prepareValidBubblewrap(fixture);
    const pack = runPack(fixture.root, fixture.out, fixture.cache, env);
    expect(pack.status, pack.stderr).toBe(0);
    const packed = join(fixture.out, "server", "account.mjs");
    expect(existsSync(packed)).toBe(true);
    expect(readFileSync(packed, "utf8")).toBe("// fixture account\n");
  });

  it("[C35] the script sets the password of a temporary data folder from standard input", () => {
    const work = mkdtempSync(join(tmpdir(), "harness-desktop-account-"));
    fixtures.push(work);
    const dataHome = join(work, "data");
    const home = join(work, "home");
    mkdirSync(dataHome, { recursive: true });
    mkdirSync(home, { recursive: true });
    const password = "desktop-horse-9";
    const database = resolveDesktopDbFolder({ XDG_DATA_HOME: dataHome }, home);
    expect(database).toBe(join(dataHome, "decaf-harness", "db"));
    expect(resolveDesktopDbFolder({ XDG_DATA_HOME: "relative/path" }, home)).toBe(join(home, ".local", "share", "decaf-harness", "db"));
    expect(resolveDesktopDbFolder({}, home)).toBe(join(home, ".local", "share", "decaf-harness", "db"));

    const created = runAccountScript(dataHome, home, password);
    expect(created.status, created.stderr).toBe(0);
    expect(`${created.stdout}${created.stderr}`).not.toContain(password);
    const owner = join(database, "fs", "harness_accounts", "owner.json");
    expect(existsSync(owner)).toBe(true);
    const first = readFileSync(owner, "utf8");
    expect(first).toContain("owner");
    expect(first).not.toContain(password);
    expect(existsSync(join(home, "wrong-root"))).toBe(false);

    const resetPassword = "desktop-horse-7";
    const reset = runAccountScript(dataHome, home, resetPassword, []);
    expect(reset.status, reset.stderr).toBe(0);
    expect(`${reset.stdout}${reset.stderr}`).not.toContain(resetPassword);
    expect(readFileSync(owner, "utf8")).not.toBe(first);
  });
});
