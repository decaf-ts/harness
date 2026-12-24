import { readdirSync, readFileSync } from "node:fs";
import { join, matchesGlob, resolve } from "node:path";
import * as ts from "typescript";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const FRONTEND = join(ROOT, "src/frontend");

/** Every UI spec of the core and of the plugins, as absolute paths. */
function uiSpecs(): string[] {
  const plugins = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(ROOT, "plugins", entry.name, "src/ui"));
  return [join(ROOT, "src/ui"), ...plugins].flatMap((dir) => ts.sys.readDirectory(dir, [".spec.ts"], ["**/node_modules"]));
}

describe("the default frontend run holds every UI spec", () => {
  it("matches each spec in the include list of the Angular test target", () => {
    const { include } = JSON.parse(readFileSync(join(FRONTEND, "angular.json"), "utf8")).projects["harness-client"]
      .architect.test.options;
    const globs = (include as string[]).map((glob) => join(FRONTEND, "src", glob));
    expect(uiSpecs().length).toBeGreaterThan(0);
    expect(uiSpecs().filter((spec) => !globs.some((glob) => matchesGlob(spec, glob)))).toEqual([]);
  });

  it("compiles each spec with tsconfig.spec.json", () => {
    const file = join(FRONTEND, "tsconfig.spec.json");
    const { fileNames } = ts.parseJsonConfigFileContent(ts.readConfigFile(file, ts.sys.readFile).config, ts.sys, FRONTEND);
    const compiled = new Set(fileNames);
    expect(uiSpecs().filter((spec) => !compiled.has(spec))).toEqual([]);
  });
});
