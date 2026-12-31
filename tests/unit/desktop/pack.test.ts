/**
 * @module harness/tests/unit/desktop/pack.test
 * @summary Checks of the desktop pack script: content of the pack (C1), a
 * missing or stale build (C2), every import owned by the lock (C3), a lock
 * that does not match the manifests (C4), the one owner of the page globals
 * and the `/api` prefix (C16), the pinned Bubblewrap with its source (C53)
 * and the carried packages: the carried copy is used, an unlisted difference
 * from the registry is refused, and an entry equal to the registry is refused
 * as no longer needed.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import { clientSourceHash, readClientStamp, writeClientStamp } from "../../../bin/client-source-stamp.mjs";

const ROOT = resolve(__dirname, "../../..");
const PACK_SCRIPT = join(ROOT, "desktop", "scripts", "pack.mjs");
const PACK_DIR = join(ROOT, "desktop", "pack");

function runPack(root: string, out: string, cache: string, env = process.env): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(
    process.execPath,
    [PACK_SCRIPT, "--root", root, "--out", out, "--cache", cache],
    { cwd: ROOT, encoding: "utf8", env }
  );
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function walk(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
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

interface CarriedFixture {
  readonly name: string;
  readonly folder: string;
}

const CARRIED_EXAMPLE: CarriedFixture = {
  name: "@decaf-ts/carried-example",
  folder: "carried/decaf-ts__carried-example",
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function writeTarball(dir: string, files: Record<string, string>, name: string): {
  path: string;
  integrity: string;
} {
  const base = Date.now() - 60_000;
  for (const [rel, content] of Object.entries(files)) {
    write(join(dir, "package", rel), content, base);
  }
  const tarPath = join(dir, name);
  const result = spawnSync("tar", ["-czf", tarPath, "-C", dir, "package"], {
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`tar failed: ${result.stderr}`);
  const bytes = readFileSync(tarPath);
  return {
    path: tarPath,
    integrity: `sha512-${createHash("sha512").update(bytes).digest("base64")}`,
  };
}

function readJsonFile<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

function rewriteJson(file: string, mutate: (value: any) => void): void {
  const value = readJsonFile<any>(file);
  mutate(value);
  write(file, JSON.stringify(value, null, 2), Date.now() - 30_000);
}

function addCarriedFixture(fixture: Fixture, options: { equal?: boolean } = {}): void {
  const base = Date.now() - 60_000;
  const pkgDir = join(fixture.root, "node_modules", CARRIED_EXAMPLE.name);
  const manifest = {
    name: CARRIED_EXAMPLE.name,
    version: "1.0.0",
    type: "module",
    main: "./lib/esm/index.js",
    module: "./lib/esm/index.js",
    exports: {
      ".": {
        import: { default: "./lib/esm/index.js" },
        default: "./lib/esm/index.js",
      },
    },
    files: ["lib"],
    dependencies: {},
    devDependencies: { "left-pad": "^1.3.0" },
  };
  write(join(pkgDir, "package.json"), JSON.stringify(manifest, null, 2), base);
  write(join(pkgDir, "LICENSE.md"), "carried licence\n", base);
  write(
    join(pkgDir, "lib/esm/index.js"),
    `export const copy = "${options.equal ? "registry" : "node_modules"}";\n`,
    base
  );
  write(join(pkgDir, "lib/esm/extra.js"), "export const extra = 1;\n", base);
  write(join(pkgDir, "lib/esm/index.js.map"), "a map\n", base);
  write(join(pkgDir, ".env"), "SECRET=1\n", base);
  write(join(pkgDir, "node_modules/nested/index.js"), "export const nested = 1;\n", base);

  const tarDir = mkdtempSync(join(tmpdir(), "harness-carried-tar-"));
  fixtures.push(tarDir);
  const tarball = writeTarball(
    tarDir,
    {
      "package.json": JSON.stringify({
        name: CARRIED_EXAMPLE.name,
        version: "1.0.0",
        type: "module",
      }),
      "lib/esm/index.js": 'export const copy = "registry";\n',
      "lib/esm/extra.js": "export const extra = 1;\n",
    },
    "carried-example.tgz"
  );
  write(
    join(fixture.root, "package-lock.json"),
    JSON.stringify({
      name: "@decaf-ts/harness",
      version: "0.5.0",
      lockfileVersion: 3,
      requires: true,
      packages: {
        "": { name: "@decaf-ts/harness", version: "0.5.0" },
        [`node_modules/${CARRIED_EXAMPLE.name}`]: {
          version: "1.0.0",
          resolved: pathToFileURL(tarball.path).href,
          integrity: tarball.integrity,
        },
      },
    }),
    base
  );
  rewriteJson(join(fixture.root, "package.json"), (manifestRoot) => {
    manifestRoot.dependencies = { [CARRIED_EXAMPLE.name]: "^1.0.0" };
  });
  rewriteJson(join(fixture.root, "desktop/server/package-lock.json"), (lock) => {
    lock.packages[""].dependencies = {
      ...lock.packages[""].dependencies,
      [CARRIED_EXAMPLE.name]: "^1.0.0",
    };
    lock.packages[CARRIED_EXAMPLE.folder] = {
      name: CARRIED_EXAMPLE.name,
      version: "1.0.0",
    };
    lock.packages[`node_modules/${CARRIED_EXAMPLE.name}`] = {
      resolved: CARRIED_EXAMPLE.folder,
      link: true,
    };
  });
  rewriteJson(join(fixture.root, "desktop/runtime.json"), (runtimePins) => {
    runtimePins.carried = [
      { name: CARRIED_EXAMPLE.name, reason: "fixture build ahead of the registry" },
    ];
  });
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

function addUnlistedFixture(fixture: Fixture): void {
  const name = "@decaf-ts/unlisted-example";
  const base = Date.now() - 60_000;
  const pkgDir = join(fixture.root, "node_modules", name);
  write(
    join(pkgDir, "package.json"),
    JSON.stringify({ name, version: "1.0.0", type: "module", files: ["lib"] }),
    base
  );
  write(
    join(pkgDir, "lib/esm/index.js"),
    'export const copy = "node_modules";\n',
    base
  );
  const tarDir = mkdtempSync(join(tmpdir(), "harness-unlisted-tar-"));
  fixtures.push(tarDir);
  const tarball = writeTarball(
    tarDir,
    {
      "package.json": JSON.stringify({ name, version: "1.0.0", type: "module" }),
      "lib/esm/index.js": 'export const copy = "registry";\n',
    },
    "unlisted-example.tgz"
  );
  write(
    join(fixture.root, "package-lock.json"),
    JSON.stringify({
      name: "@decaf-ts/harness",
      version: "0.5.0",
      lockfileVersion: 3,
      requires: true,
      packages: {
        "": { name: "@decaf-ts/harness", version: "0.5.0" },
        [`node_modules/${name}`]: {
          version: "1.0.0",
          resolved: pathToFileURL(tarball.path).href,
          integrity: tarball.integrity,
        },
      },
    }),
    base
  );
  rewriteJson(join(fixture.root, "package.json"), (manifestRoot) => {
    manifestRoot.dependencies = { [name]: "^1.0.0" };
  });
  rewriteJson(join(fixture.root, "desktop/server/package-lock.json"), (lock) => {
    lock.packages[""].dependencies = {
      ...lock.packages[""].dependencies,
      [name]: "^1.0.0",
    };
    lock.packages[`node_modules/${name}`] = {
      version: "1.0.0",
      resolved: pathToFileURL(tarball.path).href,
      integrity: tarball.integrity,
    };
  });
}

function addPackLockDifferenceFixture(fixture: Fixture): string {
  const name = "@decaf-ts/pack-lock-example";
  const base = Date.now() - 60_000;
  const pkgDir = join(fixture.root, "node_modules", name);
  write(
    join(pkgDir, "package.json"),
    JSON.stringify({ name, version: "1.0.0", type: "module", files: ["lib"] }),
    base
  );
  write(join(pkgDir, "lib/esm/index.js"), 'export const copy = "node_modules";\n', base);
  const makeTar = (version: string, content: string) => {
    const tarDir = mkdtempSync(join(tmpdir(), "harness-packlock-tar-"));
    fixtures.push(tarDir);
    return writeTarball(
      tarDir,
      {
        "package.json": JSON.stringify({ name, version, type: "module" }),
        "lib/esm/index.js": content,
      },
      `packlock-${version}.tgz`
    );
  };
  const installedTarball = makeTar("1.0.0", 'export const copy = "node_modules";\n');
  const packTarball = makeTar("1.0.2", 'export const copy = "registry";\n');
  write(
    join(fixture.root, "package-lock.json"),
    JSON.stringify({
      name: "@decaf-ts/harness",
      version: "0.5.0",
      lockfileVersion: 3,
      requires: true,
      packages: {
        "": { name: "@decaf-ts/harness", version: "0.5.0" },
        [`node_modules/${name}`]: {
          version: "1.0.0",
          resolved: pathToFileURL(installedTarball.path).href,
          integrity: installedTarball.integrity,
        },
      },
    }),
    base
  );
  rewriteJson(join(fixture.root, "package.json"), (manifestRoot) => {
    manifestRoot.dependencies = { [name]: "^1.0.0" };
  });
  rewriteJson(join(fixture.root, "desktop/server/package-lock.json"), (lock) => {
    lock.packages[""].dependencies = {
      ...lock.packages[""].dependencies,
      [name]: "^1.0.0",
    };
    lock.packages[`node_modules/${name}`] = {
      version: "1.0.2",
      resolved: pathToFileURL(packTarball.path).href,
      integrity: packTarball.integrity,
    };
  });
  return name;
}

describe("desktop pack", () => {
  let realPack: { status: number | null; stdout: string; stderr: string } | undefined;
  const ensureRealPack = () => {
    realPack ??= runPack(ROOT, PACK_DIR, join(ROOT, "desktop", ".cache"));
    return realPack;
  };

  afterAll(() => {
    for (const fixture of fixtures.splice(0)) {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  it("C1 carries only compiled code that still has a source", () => {
    const pack = ensureRealPack();
    expect(pack.status, pack.stderr).toBe(0);
    const files = walk(PACK_DIR);
    expect(files.length).toBeGreaterThan(100);
    for (const rel of files) {
      const segments = rel.split("/");
      const carried = rel.startsWith("server/carried/");
      expect(segments, rel).not.toContain("node_modules");
      if (!carried) {
        expect(segments, rel).not.toContain("src");
        expect(segments, rel).not.toContain("tests");
      }
      expect(rel.endsWith(".map"), rel).toBe(false);
      expect(rel.endsWith(".d.ts"), rel).toBe(false);
      expect(/\.d\.(cts|mts)$/.test(rel), rel).toBe(false);
      expect(basename(rel).startsWith(".env"), rel).toBe(false);
      expect(rel.startsWith("server/plugins/dummy/"), rel).toBe(false);
      expect(rel.startsWith("server/plugins/creator/"), rel).toBe(false);
      expect(/\/dist\/ui\//.test(rel) || /\/lib\/esm\/ui\//.test(rel), rel).toBe(false);
      if (carried) {
        expect(/(^|\/)(lib\/cjs|lib\/types|dist)\//.test(rel), rel).toBe(false);
      }
    }
    // @decaf-ts/integrations resolves and verifies the pinned ripgrep binary on
    // demand (ensureRipgrepBinary); no rg executable travels in the pack.
    expect(
      files.filter((rel) => rel.startsWith("server/") && /(^|\/)rg(\.exe)?$/.test(rel))
    ).toHaveLength(0);
    const serverFiles = files.filter((rel) => rel.startsWith("server/"));
    for (const rel of serverFiles) {
      if (!rel.endsWith(".js")) continue;
      let sourceDir: string;
      let relInPackage: string;
      if (rel.startsWith("server/lib/esm/")) {
        sourceDir = join(ROOT, "src");
        relInPackage = rel.slice("server/lib/esm/".length);
      } else if (rel.startsWith("server/harness-plugin-sdk/lib/esm/")) {
        sourceDir = join(ROOT, "harness-plugin-sdk", "src");
        relInPackage = rel.slice("server/harness-plugin-sdk/lib/esm/".length);
      } else if (rel.startsWith("server/plugins/")) {
        const rest = rel.slice("server/plugins/".length);
        const folder = rest.split("/")[0];
        const afterFolder = rest.slice(folder.length + 1);
        const buildMarker = afterFolder.startsWith("dist/") ? "dist/" : "lib/esm/";
        sourceDir = join(ROOT, "plugins", folder, "src");
        relInPackage = afterFolder.slice(buildMarker.length);
      } else {
        continue;
      }
      const source = relInPackage.replace(/\.js$/, ".ts");
      expect(existsSync(join(sourceDir, source)), `${rel} has a source`).toBe(true);
      const built = join(PACK_DIR, rel);
      expect(statSync(built).mtimeMs).toBeGreaterThanOrEqual(
        statSync(join(sourceDir, source)).mtimeMs
      );
    }
    const packJson = JSON.parse(readFileSync(join(PACK_DIR, "pack.json"), "utf8")) as {
      id: string;
      version: string;
    };
    expect(packJson.id).toMatch(/^[0-9a-f]{64}$/);
    const rootVersion = (
      JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string }
    ).version;
    expect(packJson.version).toBe(rootVersion);
    expect(existsSync(join(PACK_DIR, "server/package.json"))).toBe(true);
    expect(existsSync(join(PACK_DIR, "server/package-lock.json"))).toBe(true);
    expect(existsSync(join(PACK_DIR, "server/start.mjs"))).toBe(true);
    expect(existsSync(join(PACK_DIR, "client/index.html"))).toBe(true);
  });

  it("C2 names what is missing or old", () => {
    const missing = makeFixture();
    rmSync(join(missing.root, "plugins/demo/dist"), { recursive: true, force: true });
    const missingResult = runPack(missing.root, missing.out, missing.cache);
    expect(missingResult.status).toBe(1);
    expect(missingResult.stderr).toContain("plugin demo");
    expect(missingResult.stderr).toContain("is not built");

    const stale = makeFixture();
    const future = new Date(Date.now() + 60_000);
    utimesSync(join(stale.root, "plugins/demo/src/index.ts"), future, future);
    const staleResult = runPack(stale.root, stale.out, stale.cache);
    expect(staleResult.status).toBe(1);
    expect(staleResult.stderr).toContain("plugin demo");
    expect(staleResult.stderr).toContain("is older than its source");

    const noPage = makeFixture();
    rmSync(join(noPage.root, "build"), { recursive: true, force: true });
    const noPageResult = runPack(noPage.root, noPage.out, noPage.cache);
    expect(noPageResult.status).toBe(1);
    expect(noPageResult.stderr).toContain("client page is not built");
  });

  it("C2b refuses a page older than its sources, configs or installed library, or a deleted source", () => {
    const shared = makeFixture();
    write(join(shared.root, "plugins/demo/src/shared/index.ts"), "export const shared = 2;\n", Date.now());
    const sharedResult = runPack(shared.root, shared.out, shared.cache);
    expect(sharedResult.status).toBe(1);
    expect(sharedResult.stderr).toContain("client page is older than its source");

    const sdk = makeFixture();
    write(join(sdk.root, "harness-plugin-sdk/src/index.ts"), "export const sdk = 2;\n", Date.now());
    const sdkResult = runPack(sdk.root, sdk.out, sdk.cache);
    expect(sdkResult.status).toBe(1);
    expect(sdkResult.stderr).toContain("client page is older than its source");

    const deleted = makeFixture();
    rmSync(join(deleted.root, "src/frontend/src/main.ts"));
    const deletedResult = runPack(deleted.root, deleted.out, deleted.cache);
    expect(deletedResult.status).toBe(1);
    expect(deletedResult.stderr).toContain("client page is older than its source");

    const frontendConfig = makeFixture();
    write(join(frontendConfig.root, "src/frontend/tsconfig.json"), '{"compilerOptions":{}}\n', Date.now());
    const frontendConfigResult = runPack(frontendConfig.root, frontendConfig.out, frontendConfig.cache);
    expect(frontendConfigResult.status).toBe(1);
    expect(frontendConfigResult.stderr).toContain("client page is older than its source");

    const rootConfig = makeFixture();
    write(join(rootConfig.root, "tsconfig.json"), '{"compilerOptions":{}}\n', Date.now());
    const rootConfigResult = runPack(rootConfig.root, rootConfig.out, rootConfig.cache);
    expect(rootConfigResult.status).toBe(1);
    expect(rootConfigResult.stderr).toContain("client page is older than its source");

    const library = makeFixture();
    write(
      join(library.root, "node_modules/@decaf-ts/for-angular/fesm2022/library.mjs"),
      "export const library = 2;\n",
      Date.now()
    );
    const libraryResult = runPack(library.root, library.out, library.cache);
    expect(libraryResult.status).toBe(1);
    expect(libraryResult.stderr).toContain("client page is older than its source");

    const unstamped = makeFixture();
    rmSync(join(unstamped.root, "build/client/source-stamp.json"));
    const unstampedResult = runPack(unstamped.root, unstamped.out, unstamped.cache);
    expect(unstampedResult.status).toBe(1);
    expect(unstampedResult.stderr).toContain("no source stamp");
  });

  it("the stamp keeps the hash taken before the build", () => {
    const fixture = makeFixture();
    const before = clientSourceHash(fixture.root);
    write(join(fixture.root, "src/frontend/src/main.ts"), "export const page = 2;\n", Date.now());
    const stamp = writeClientStamp(fixture.root, before);
    expect(stamp.hash).toBe(before);
    expect(readClientStamp(fixture.root)?.hash).toBe(before);
    expect(clientSourceHash(fixture.root)).not.toBe(before);
  });

  it("a new commit of documents does not make the page old", () => {
    const fixture = makeFixture();
    const env = prepareValidBubblewrap(fixture);
    const git = (args: string[]) =>
      spawnSync("git", ["-C", fixture.root, ...args], {
        encoding: "utf8",
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: "fixture",
          GIT_AUTHOR_EMAIL: "fixture@example.invalid",
          GIT_COMMITTER_NAME: "fixture",
          GIT_COMMITTER_EMAIL: "fixture@example.invalid",
        },
      });
    expect(git(["init", "-q"]).status).toBe(0);
    expect(git(["add", "-A"]).status).toBe(0);
    expect(git(["commit", "-q", "-m", "first"]).status).toBe(0);
    writeClientStamp(fixture.root);
    write(join(fixture.root, "README.md"), "second commit\n", Date.now());
    expect(git(["add", "README.md"]).status).toBe(0);
    expect(git(["commit", "-q", "-m", "second"]).status).toBe(0);
    const result = runPack(fixture.root, fixture.out, fixture.cache, env);
    expect(result.status, result.stderr).toBe(0);
  });

  it("C1b carries the runtime files plugins name in their manifest files", () => {
    const pack = ensureRealPack();
    expect(pack.status, pack.stderr).toBe(0);
    for (const folder of readdirSync(join(PACK_DIR, "server/plugins"))) {
      const manifest = JSON.parse(
        readFileSync(join(ROOT, "plugins", folder, "package.json"), "utf8")
      ) as { files?: string[]; main?: string; decaf?: { plugin?: { entry?: string } } };
      const entry = manifest.decaf?.plugin?.entry ?? manifest.main ?? "./lib/esm/index.js";
      const buildTop = entry.replace(/^\.\//, "").split("/")[0];
      for (const raw of manifest.files ?? []) {
        if (raw.startsWith("!") || raw.startsWith(buildTop)) continue;
        expect(
          existsSync(join(PACK_DIR, "server/plugins", folder, raw)),
          `${folder}: ${raw} is in the pack`
        ).toBe(true);
      }
    }
    for (const rel of [
      "server/plugins/gen-ui/skills/genui/SKILL.md",
      "server/plugins/gen-ui/THIRD_PARTY_NOTICES.md",
      "server/plugins/modlens/skills/modlens/SKILL.md",
      "server/plugins/workflow/skills/pstack/skills",
      "server/plugins/browser/NOTICE",
    ]) {
      expect(existsSync(join(PACK_DIR, rel)), rel).toBe(true);
    }
  });

  it("the pack lock installs the versions of the root lock", () => {
    const pack = ensureRealPack();
    expect(pack.status, pack.stderr).toBe(0);
    const rootLock = readJsonFile<{
      packages: Record<string, { version?: string; link?: boolean }>;
    }>(join(ROOT, "package-lock.json"));
    const packLock = readJsonFile<{
      packages: Record<string, { version?: string; link?: boolean }>;
    }>(join(PACK_DIR, "server/package-lock.json"));
    const differences: string[] = [];
    for (const [key, entry] of Object.entries(packLock.packages)) {
      if (!key || entry.link || !key.includes("node_modules/")) continue;
      const rootEntry = rootLock.packages[key];
      if (!rootEntry || rootEntry.version === undefined) continue;
      if (rootEntry.version !== entry.version && key !== "node_modules/node-pty") {
        differences.push(`${key}: ${rootEntry.version} -> ${entry.version}`);
      }
    }
    expect(differences).toEqual([]);
  });

  it("C3 every import has an owner in the pack", () => {
    const pack = ensureRealPack();
    expect(pack.status, pack.stderr).toBe(0);
    const lock = JSON.parse(
      readFileSync(join(PACK_DIR, "server/package-lock.json"), "utf8")
    ) as { packages: Record<string, { link?: boolean }> };
    const lockKeys = Object.keys(lock.packages);
    expect(lockKeys.filter((key) => /node_modules\/@angular\//.test(key))).toEqual([]);
    expect(
      lockKeys.filter((key) => key.endsWith("@decaf-ts/for-angular"))
    ).toEqual([]);
    const packed = lockKeys
      .filter((key) => key && lock.packages[key] && !lock.packages[key].link)
      .map((key) => {
        const marker = "node_modules/";
        const index = key.lastIndexOf(marker);
        if (index < 0) return undefined;
        const rest = key.slice(index + marker.length);
        return rest.startsWith("@")
          ? rest.split("/").slice(0, 2).join("/")
          : rest.split("/")[0];
      })
      .filter((value): value is string => typeof value === "string");
    const workspaces = new Set(packed);
    workspaces.add("@decaf-ts/harness");
    const carriedRoot = join(PACK_DIR, "server/carried");
    const manifests = [
      join(PACK_DIR, "server/package.json"),
      join(PACK_DIR, "server/harness-plugin-sdk/package.json"),
      ...readdirSync(join(PACK_DIR, "server/plugins")).map((folder) =>
        join(PACK_DIR, "server/plugins", folder, "package.json")
      ),
      ...(existsSync(carriedRoot)
        ? readdirSync(carriedRoot).map((folder) =>
            join(carriedRoot, folder, "package.json")
          )
        : []),
    ];
    const named = new Set<string>();
    for (const manifest of manifests) {
      const parsed = JSON.parse(readFileSync(manifest, "utf8")) as {
        name?: string;
        dependencies?: Record<string, string>;
      };
      if (parsed.name) {
        named.add(parsed.name);
        workspaces.add(parsed.name);
      }
      for (const name of Object.keys(parsed.dependencies ?? {})) named.add(name);
    }
    // Optional peers that carried packages load dynamically or only through
    // code paths the packed server never runs (their imports are not installs).
    const OPTIONAL_PEER_EXCEPTIONS = new Set([
      "helmet",
      "@kubernetes/client-node",
      "@aws-sdk/client-secrets-manager",
      "@azure/keyvault-secrets",
      "@google-cloud/secret-manager",
      "@grpc/grpc-js",
      "frappe-js-sdk",
      "redis",
      "ssh2",
      "imapflow",
    ]);
    const locked = new Set(packed);
    for (const rel of walk(join(PACK_DIR, "server"))) {
      if (!rel.endsWith(".js") || rel.startsWith("harness-plugin-sdk/")) continue;
      const text = readFileSync(join(PACK_DIR, "server", rel), "utf8");
      const imports = ts.preProcessFile(text, true, true).importedFiles;
      for (const entry of imports) {
        const specifier = entry.fileName;
        if (
          specifier.startsWith(".") ||
          specifier.startsWith("/") ||
          isBuiltin(specifier)
        ) {
          continue;
        }
        const name = specifier.startsWith("@")
          ? specifier.split("/").slice(0, 2).join("/")
          : specifier.split("/")[0];
        if (OPTIONAL_PEER_EXCEPTIONS.has(name)) continue;
        expect(
          workspaces.has(name) || locked.has(name),
          `${rel}: ${specifier} has no owner in the lock`
        ).toBe(true);
        expect(named.has(name) || workspaces.has(name), `${rel}: ${specifier} is not named`).toBe(
          true
        );
      }
    }
  });

  it("C4 refuses a lock that does not match", () => {
    const changed = makeFixture();
    const manifestPath = join(changed.root, "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      version: string;
    };
    manifest.version = "9.9.9";
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const changedResult = runPack(changed.root, changed.out, changed.cache);
    expect(changedResult.status).toBe(1);
    expect(changedResult.stderr).toContain("node desktop/scripts/pack.mjs --write-lock");
    expect(changedResult.stderr).toContain("9.9.9");

    const pluginChanged = makeFixture();
    const pluginPath = join(pluginChanged.root, "plugins/demo/package.json");
    const plugin = JSON.parse(readFileSync(pluginPath, "utf8")) as { version: string };
    plugin.version = "0.2.0";
    writeFileSync(pluginPath, JSON.stringify(plugin));
    const pluginResult = runPack(pluginChanged.root, pluginChanged.out, pluginChanged.cache);
    expect(pluginResult.status).toBe(1);
    expect(pluginResult.stderr).toMatch(/plugins\/demo|0\.2\.0/);
    expect(pluginResult.stderr).toContain("node desktop/scripts/pack.mjs --write-lock");

    const broken = makeFixture();
    const lockPath = join(broken.root, "desktop/server/package-lock.json");
    const lock = JSON.parse(readFileSync(lockPath, "utf8")) as {
      packages: Record<string, unknown>;
    };
    lock.packages["node_modules/left-pad"] = { version: "1.3.0" };
    writeFileSync(lockPath, JSON.stringify(lock));
    const brokenResult = runPack(broken.root, broken.out, broken.cache);
    expect(brokenResult.status).toBe(1);
    expect(brokenResult.stderr).toContain("no integrity hash");
    expect(brokenResult.stderr).toContain("node desktop/scripts/pack.mjs --write-lock");
  });

  it("C16 one owner of the page and of the api prefix", () => {
    const files = walk(join(ROOT, "src/backend")).filter((rel) => rel.endsWith(".ts"));
    const stripComments = (text: string): string =>
      text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const offenders: string[] = [];
    for (const rel of files) {
      if (rel === "server/remote/client.ts") continue;
      const code = stripComments(readFileSync(join(ROOT, "src/backend", rel), "utf8"));
      if (/HARNESS_(API_BASE_URL|API_TOKEN|DESKTOP)\s*=/.test(code)) {
        offenders.push(`${rel} writes a page global`);
      }
      if (/"\/api|'\/api|`\/api/.test(code)) {
        offenders.push(`${rel} handles the /api prefix`);
      }
    }
    expect(offenders).toEqual([]);
    const client = readFileSync(join(ROOT, "src/backend/server/remote/client.ts"), "utf8");
    expect(client).toContain("HARNESS_API_BASE_URL");
    expect(client).toContain("HARNESS_API_TOKEN");
    expect(client).toContain("HARNESS_DESKTOP");
    expect(client).toContain("stripApiPrefix");
  });

  it("C53 bubblewrap is the pinned one and brings its source", () => {
    const pack = ensureRealPack();
    expect(pack.status, pack.stderr).toBe(0);
    const runtime = JSON.parse(
      readFileSync(join(ROOT, "desktop/runtime.json"), "utf8")
    ) as {
      bubblewrap: {
        file: string;
        sha256: string;
        sources: Array<{ file: string; sha256: string }>;
      };
    };
    const dir = join(PACK_DIR, "bubblewrap");
    const bwrap = join(dir, "bwrap");
    expect(existsSync(bwrap)).toBe(true);
    expect(statSync(bwrap).mode & 0o111).not.toBe(0);
    const copying = readFileSync(join(dir, "COPYING"), "utf8");
    expect(copying).toContain("GNU LIBRARY GENERAL PUBLIC LICENSE");
    const copyright = readFileSync(join(dir, "copyright"), "utf8");
    expect(copyright).toContain("Upstream-Name: bubblewrap");
    expect(runtime.bubblewrap.sources).toHaveLength(3);
    for (const source of runtime.bubblewrap.sources) {
      const file = join(dir, source.file);
      expect(existsSync(file), source.file).toBe(true);
      const hash = spawnSync("sha256sum", [file], { encoding: "utf8" }).stdout
        .trim()
        .split(/\s+/)[0];
      expect(hash, source.file).toBe(source.sha256);
    }

    const wrong = makeFixture();
    const badCache = join(wrong.cache, "bubblewrap-test.deb");
    writeFileSync(badCache, "not the pinned package");
    chmodSync(badCache, 0o644);
    const refused = runPack(wrong.root, wrong.out, wrong.cache);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("checksum");
    expect(refused.stderr).toContain("bubblewrap-test.deb");
  });

  it("carried copy is used", () => {
    const fixture = makeFixture();
    addCarriedFixture(fixture);
    const env = prepareValidBubblewrap(fixture);
    const result = runPack(fixture.root, fixture.out, fixture.cache, env);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`carried until published: ${CARRIED_EXAMPLE.name}`);
    expect(result.stdout).toContain("desktop/runtime.json");

    const serverRoot = join(fixture.out, "server");
    const carriedDir = join(serverRoot, CARRIED_EXAMPLE.folder);
    expect(existsSync(join(carriedDir, "LICENSE.md"))).toBe(true);
    expect(readFileSync(join(carriedDir, "lib/esm/index.js"), "utf8")).toContain(
      "node_modules"
    );
    expect(existsSync(join(carriedDir, "lib/esm/extra.js"))).toBe(true);
    expect(existsSync(join(carriedDir, "lib/esm/index.js.map"))).toBe(false);
    expect(existsSync(join(carriedDir, ".env"))).toBe(false);
    expect(existsSync(join(carriedDir, "node_modules"))).toBe(false);
    const carriedManifest = readJsonFile<{
      name: string;
      version: string;
      devDependencies?: unknown;
    }>(join(carriedDir, "package.json"));
    expect(carriedManifest.name).toBe(CARRIED_EXAMPLE.name);
    expect(carriedManifest.version).toBe("1.0.0");
    expect(carriedManifest.devDependencies).toBeUndefined();

    const rootManifest = readJsonFile<{
      workspaces: string[];
      dependencies: Record<string, string>;
    }>(join(serverRoot, "package.json"));
    expect(rootManifest.workspaces).toContain("carried/*");
    expect(rootManifest.dependencies[CARRIED_EXAMPLE.name]).toBe("^1.0.0");
    const lock = readJsonFile<{
      packages: Record<string, { link?: boolean; resolved?: string }>;
    }>(join(serverRoot, "package-lock.json"));
    expect(lock.packages[`node_modules/${CARRIED_EXAMPLE.name}`]).toEqual({
      resolved: CARRIED_EXAMPLE.folder,
      link: true,
    });
  });

  it("an unlisted difference from the registry is refused", () => {
    const fixture = makeFixture();
    addUnlistedFixture(fixture);
    const result = runPack(fixture.root, fixture.out, fixture.cache);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("@decaf-ts/unlisted-example");
    expect(result.stderr).toContain("carried");
    expect(result.stderr).toContain("desktop/runtime.json");
  });

  it("the check of our packages compares against the pack lock, not the root lock", () => {
    const fixture = makeFixture();
    const name = addPackLockDifferenceFixture(fixture);
    const result = runPack(fixture.root, fixture.out, fixture.cache);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(name);
    expect(result.stderr).toContain("not the code of the registry tarball of the lock");
    expect(result.stderr).toContain("carried");
  });

  it("a carried entry equal to the registry is refused as no longer needed", () => {
    const fixture = makeFixture();
    addCarriedFixture(fixture, { equal: true });
    const result = runPack(fixture.root, fixture.out, fixture.cache);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(CARRIED_EXAMPLE.name);
    expect(result.stderr).toContain("no longer needed");
    expect(result.stderr).toContain('remove it from "carried"');
  });
});
