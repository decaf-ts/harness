import "reflect-metadata";
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Model } from "@decaf-ts/decorator-validation";
import { Session } from "../../src/shared/session/models";

const ROOT = realpathSync(resolve(__dirname, "../.."));

/** Installed package names of one node_modules scope under the harness root. */
function packagesOf(scope: string): string[] {
  const dir = join(ROOT, "node_modules", scope);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, "package.json")))
    .map((name) => `${scope}/${name}`);
}

/** Workspace folders of the repository (plugins and the plugin SDK). */
function workspaceAnchors(): string[] {
  const anchors = [ROOT];
  for (const name of readdirSync(join(ROOT, "plugins"))) {
    const dir = join(ROOT, "plugins", name);
    if (existsSync(join(dir, "package.json"))) anchors.push(dir);
  }
  const sdk = join(ROOT, "harness-plugin-sdk");
  if (existsSync(join(sdk, "package.json"))) anchors.push(sdk);
  const forNest = join(ROOT, "node_modules/@decaf-ts/for-nest");
  if (existsSync(join(forNest, "package.json"))) anchors.push(realpathSync(forNest));
  return anchors;
}

/** Physical package.json of a package as Node resolves it from an anchor folder. */
function resolvedPackageJson(anchor: string, specifier: string): string {
  let dir = realpathSync(anchor);
  while (true) {
    const candidate = join(dir, "node_modules", specifier, "package.json");
    if (existsSync(candidate)) return realpathSync(candidate);
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`Cannot locate the package.json of ${specifier} from ${anchor}`);
    }
    dir = parent;
  }
}

describe("one physical copy of each Decaf and Nest package", () => {
  const packages = [...packagesOf("@decaf-ts"), ...packagesOf("@nestjs")];

  it("resolves every @decaf-ts and @nestjs package from every workspace anchor to the same copy", () => {
    const anchors = workspaceAnchors();
    const split: string[] = [];
    for (const specifier of packages) {
      const fromRoot = resolvedPackageJson(ROOT, specifier);
      for (const anchor of anchors) {
        const fromAnchor = resolvedPackageJson(anchor, specifier);
        if (fromAnchor !== fromRoot) {
          split.push(`${specifier} from ${anchor}: ${fromAnchor} !== ${fromRoot}`);
        }
      }
    }
    expect(split).toEqual([]);
  });

  it("shares the Model class between the sources and the harness root", () => {
    expect(Session.prototype instanceof Model).toBe(true);
  });
});
