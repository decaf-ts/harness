/**
 * @module tests/unit/plugins/gen-ui/engine-assets-build.test
 * @description Guards the GenUI lazy engine bundle build step.
 * @summary BUG-22-12-2026-29: `GenuiEnvironment.genui.assets.directory` defaults to
 * `dist/assets` inside the plugin package and the client requests flat route files
 * (`GET /genui/assets/mermaid.js`), but the plugin build never created that folder, so
 * every engine answered 404. The build must copy the engines that are installed in this
 * repository into `dist/assets` under the loader's route file names, and the packed
 * package must include `dist`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { GenuiEnvironment } from "../../../../plugins/gen-ui/src/shared/config";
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

function installed(path: string): string | undefined {
  const abs = join(ROOT, "node_modules", path);
  return existsSync(abs) ? abs : undefined;
}

describe("genui engine asset build", () => {
  it("publishes dist and copies the engine assets in every build script", () => {
    expect(pkg.files).toContain("dist");
    expect(GenuiEnvironment.genui.assets.directory).toBe("dist/assets");
    for (const script of ["build", "build:prod"]) {
      expect(pkg.scripts[script]).toMatch(/\bnode scripts\/build-assets\.mjs/);
    }
  });

  it("copies installed engines under the loader's route names and skips missing ones", () => {
    const out = mkdtempSync(join(tmpdir(), "genui-assets-"));
    try {
      execFileSync(process.execPath, [join(PLUGIN, "scripts/build-assets.mjs"), out], {
        cwd: PLUGIN,
        encoding: "utf8",
      });
      const files = readdirSync(out).sort();
      const routes = loaderFiles();
      expect(routes).toEqual(
        expect.arrayContaining(["mermaid.js", "three.js", "maplibre.js"])
      );
      for (const file of files) {
        expect(routes).toContain(file);
      }

      // every engine installed here is copied byte for byte
      for (const [file, path] of [
        ["mermaid.js", "mermaid/dist/mermaid.min.js"],
        ["three.js", "three/build/three.min.js"],
        ["maplibre.js", "maplibre-gl/dist/maplibre-gl.js"],
      ] as const) {
        const engine = installed(path);
        if (engine) expect(readFileSync(join(out, file)).equals(readFileSync(engine))).toBe(true);
      }

      // An engine package that is not installed must produce no file, so the loader
      // keeps its clear "Failed to load GenUI asset '<file>'" error for it.
      for (const [engine, pkgName] of [
        ["mermaid", "mermaid"],
        ["three", "three"],
        ["maplibre", "maplibre-gl"],
      ] as const) {
        if (!installed(join(pkgName, "package.json"))) {
          expect(files).not.toContain(`${engine}.js`);
        }
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
