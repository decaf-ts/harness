/**
 * @module tests/unit/plugins/gen-ui/engine-assets-build.test
 * @description Guards the GenUI lazy engines: the fixed list is pinned and nothing ships in the package.
 * @summary TICKET-25-12-2026-05: a user who turns Gen UI on receives the engines (Mermaid, Three.js,
 * MapLibre) for that installation; they are no longer copied into the plugin package by the build.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { GENUI_ENGINES } from "../../../../plugins/gen-ui/src/shared/engines";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../../..");
const PLUGIN = join(ROOT, "plugins/gen-ui");
const LOADER = readFileSync(
  join(ROOT, "plugins/gen-ui/src/ui/services/genui-asset-loader.service.ts"),
  "utf8"
);
const pkg = JSON.parse(readFileSync(join(PLUGIN, "package.json"), "utf8")) as {
  files: string[];
  scripts: Record<string, string>;
};

/** Flat route file names the client loader injects from `GET /genui/assets/:file`. */
function loaderFiles(): string[] {
  return Array.from(LOADER.matchAll(/file:\s*'([^']+)'/g), (match) => match[1]);
}

describe("genui engine asset build", () => {
  it("ships no engine assets in the plugin package", () => {
    expect(pkg.files).not.toContain("dist");
    expect(existsSync(join(PLUGIN, "scripts/build-assets.mjs"))).toBe(false);
    for (const script of ["build", "build:prod"]) {
      expect(pkg.scripts[script]).not.toContain("build-assets");
    }
  });

  it("pins every engine by https URL, SHA-512 and its kept files", () => {
    expect(GENUI_ENGINES.map((engine) => engine.id).sort()).toEqual(["maplibre", "mermaid", "three"]);
    for (const engine of GENUI_ENGINES) {
      expect(engine.packages.length).toBeGreaterThan(0);
      for (const archive of engine.packages) {
        expect(archive.url.startsWith("https://")).toBe(true);
        expect(archive.integrity).toMatch(/^sha512-[A-Za-z0-9+/]+=*$/);
        expect(archive.files.length).toBeGreaterThan(0);
        for (const file of archive.files) {
          expect(file.name).not.toContain("/");
          expect(file.path).not.toContain("..");
        }
      }
    }
    const served = GENUI_ENGINES.flatMap((engine) => engine.packages.flatMap((archive) => archive.files.map((file) => file.name)));
    expect(served).toEqual(expect.arrayContaining([...loaderFiles(), "maplibre.css"]));
  });
});
