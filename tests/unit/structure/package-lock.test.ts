/**
 * @module harness/tests/unit/structure/package-lock.test
 * @description The root lock keeps the versions the merged manifests ask for: an override range of
 * `package.json` holds on the locked entry, and a nested package satisfies the range of its parent.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { satisfies } from "semver";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

interface LockEntry {
  version?: string;
  link?: boolean;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const manifest = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as {
  overrides?: Record<string, unknown>;
};
const lock = JSON.parse(readFileSync(resolve(ROOT, "package-lock.json"), "utf8")) as {
  packages: Record<string, LockEntry>;
};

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
});
