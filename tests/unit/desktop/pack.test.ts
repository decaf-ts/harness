/**
 * @module harness/tests/unit/desktop/pack.test
 * @summary Checks of the desktop pack script: content of the pack (C1), a
 * missing or stale build (C2), every import owned by the lock (C3), a lock
 * that does not match the manifests (C4), the one owner of the page globals
 * and the `/api` prefix (C16) and the pinned Bubblewrap with its source (C53).
 */
import { spawnSync } from "node:child_process";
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
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const PACK_SCRIPT = join(ROOT, "desktop", "scripts", "pack.mjs");
const PACK_DIR = join(ROOT, "desktop", "pack");

function runPack(root: string, out: string, cache: string): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(
    process.execPath,
    [PACK_SCRIPT, "--root", root, "--out", out, "--cache", cache],
    { cwd: ROOT, encoding: "utf8" }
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
          "@decaf-ts/for-os": "^1.2.0",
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
  write(join(root, "plugins/demo/dist/index.js"), "export const demo = 1;\n", base + 1_000);
  write(join(root, "src/frontend/src/main.ts"), "export const page = 1;\n", base);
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
  return { root, out, cache };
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
      expect(segments, rel).not.toContain("node_modules");
      expect(segments, rel).not.toContain("src");
      expect(segments, rel).not.toContain("tests");
      expect(rel.endsWith(".map"), rel).toBe(false);
      expect(rel.endsWith(".d.ts"), rel).toBe(false);
      expect(basename(rel).startsWith(".env"), rel).toBe(false);
      expect(rel.startsWith("server/plugins/dummy/"), rel).toBe(false);
      expect(rel.startsWith("server/plugins/creator/"), rel).toBe(false);
      expect(/\/dist\/ui\//.test(rel) || /\/lib\/esm\/ui\//.test(rel), rel).toBe(false);
    }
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
    const manifests = [
      join(PACK_DIR, "server/package.json"),
      join(PACK_DIR, "server/harness-plugin-sdk/package.json"),
      ...readdirSync(join(PACK_DIR, "server/plugins")).map((folder) =>
        join(PACK_DIR, "server/plugins", folder, "package.json")
      ),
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
          specifier.startsWith("node:")
        ) {
          continue;
        }
        const name = specifier.startsWith("@")
          ? specifier.split("/").slice(0, 2).join("/")
          : specifier.split("/")[0];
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
});
