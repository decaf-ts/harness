/**
 * @module harness/tests/unit/structure/package-lock.test
 * @description The root lock keeps the versions the merged manifests ask for: an override range of
 * `package.json` holds on the locked entry, a nested package satisfies the range of its parent, and
 * every dependency of every workspace resolves in the lock, as npm looks it up (own `node_modules`,
 * then the ancestors up to the root), to a version that satisfies its range.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { satisfies } from "semver";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

interface LockEntry {
  version?: string;
  resolved?: string;
  link?: boolean;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

interface WorkspaceManifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const manifest = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as {
  overrides?: Record<string, unknown>;
  workspaces?: string[];
};
const lock = JSON.parse(readFileSync(resolve(ROOT, "package-lock.json"), "utf8")) as {
  packages: Record<string, LockEntry>;
};

function workspaceDirs(): string[] {
  const dirs: string[] = [];
  for (const pattern of manifest.workspaces ?? []) {
    if (pattern.endsWith("/*")) {
      const base = pattern.slice(0, -2);
      if (!existsSync(resolve(ROOT, base))) continue;
      for (const name of readdirSync(resolve(ROOT, base)).sort()) {
        const dir = `${base}/${name}`;
        if (existsSync(resolve(ROOT, dir, "package.json"))) dirs.push(dir);
      }
    } else if (existsSync(resolve(ROOT, pattern, "package.json"))) {
      dirs.push(pattern);
    }
  }
  return dirs;
}

function lookup(dir: string, name: string): { key: string; version: string } | undefined {
  const parts = dir.split("/");
  for (let i = parts.length; i >= 0; i--) {
    const prefix = parts.slice(0, i).join("/");
    const key = prefix ? `${prefix}/node_modules/${name}` : `node_modules/${name}`;
    const entry = lock.packages[key];
    if (!entry) continue;
    const target = entry.link ? lock.packages[entry.resolved ?? ""] : entry;
    return target?.version ? { key, version: target.version } : undefined;
  }
  return undefined;
}

describe("root package-lock", () => {
  it("resolves every override range of the root manifest", () => {
    const wrong: string[] = [];
    for (const [name, range] of Object.entries(manifest.overrides ?? {})) {
      if (typeof range !== "string" || range.startsWith("$")) continue;
      const entry = lock.packages[`node_modules/${name}`];
      if (!entry?.version) continue;
      if (!satisfies(entry.version, range)) wrong.push(`${name}@${entry.version} does not satisfy ${range}`);
    }
    expect(wrong).toEqual([]);
  });

  it("has every nested package satisfying the range of its parent entry", () => {
    const wrong: string[] = [];
    for (const [key, entry] of Object.entries(lock.packages)) {
      const marker = "/node_modules/";
      const index = key.indexOf(marker);
      if (index < 0 || entry.link || !entry.version) continue;
      const parent = lock.packages[key.slice(0, index)];
      const name = key.slice(key.lastIndexOf("node_modules/") + "node_modules/".length);
      const range = {
        ...parent?.dependencies,
        ...parent?.optionalDependencies,
        ...parent?.peerDependencies,
      }[name];
      if (!range) continue;
      if (!satisfies(entry.version, range)) {
        wrong.push(`${key}@${entry.version} does not satisfy ${range}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("resolves every workspace dependency in the lock to a version satisfying its range", () => {
    const wrong: string[] = [];
    for (const dir of workspaceDirs()) {
      const workspace = JSON.parse(readFileSync(resolve(ROOT, dir, "package.json"), "utf8")) as WorkspaceManifest;
      const deps = { ...workspace.dependencies, ...workspace.devDependencies };
      for (const [name, range] of Object.entries(deps)) {
        const found = lookup(dir, name);
        if (!found) {
          wrong.push(`${dir}: ${name}@${range} is missing from the lock`);
        } else if (!satisfies(found.version, range)) {
          wrong.push(`${dir}: ${name}@${found.version} (${found.key}) does not satisfy ${range}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
