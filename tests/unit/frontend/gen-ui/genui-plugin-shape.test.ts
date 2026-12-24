/**
 * The shape of the generated UI after its move: no core UI copy, no token of its own, one runtime and complete
 * component folders.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../../..");
const UI = "plugins/gen-ui/src/ui";
const SHARED = "plugins/gen-ui/src/shared";
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const files = (folder: string): string[] =>
  existsSync(join(ROOT, folder))
    ? readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8", withFileTypes: true })
        .filter((entry) => entry.isFile() && !/(^|\/)(node_modules|dist|lib)(\/|$)/.test(entry.parentPath))
        .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length + 1))
    : [];

describe("the generated UI in its plugin", () => {
  it("GU35: the screen of the plugin has no token, size or colour of its own", () => {
    const own = /--(?:dcf-g|dcf-alias|dcf-static|genui|gantt|decaf)-|text-\[length:|#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d/;
    // Specs and stories carry the colours an agent would send, which are data.
    const found = files(UI).filter((file) => !/\.(spec|stories)\.ts$/.test(file) && own.test(read(file)));
    expect(found).toEqual([]);
    expect(files("src").concat(files("plugins")).filter((file) => file.endsWith("_genui-palette.scss"))).toEqual([]);
  });

  it("GU37: the core UI folder and its alias are gone and nothing imports them", () => {
    const sources = ["src", "plugins", "tests/unit", "tests/integration"]
      .flatMap(files)
      .concat("vitest.config.ts", "vitest.coverage.config.ts", "vitest.package-coverage.config.ts")
      .filter((file) => /\.(ts|json|cjs)$/.test(file) && !file.startsWith("tests/fixtures/") && !file.includes("/.angular/"));
    const imports = /(?:from|import\()\s*["'](?:@harness\/gen-ui|(?:\.\.\/)+(?:src\/)?(?:ui\/)?gen-ui\/)|["']@harness\/gen-ui["']\s*:|\^@harness\/gen-ui/;
    expect(sources.filter((file) => imports.test(read(file)))).toEqual([]);
    expect(existsSync(join(ROOT, "src/ui/gen-ui"))).toBe(false);
  });

  it("GU39: every component folder is complete and exports its component once", () => {
    const api = read(`${UI}/public-api.ts`);
    const folders = readdirSync(join(ROOT, UI, "components"));
    expect(folders.length).toBeGreaterThan(14);
    for (const name of folders) {
      const folder = `${UI}/components/${name}`;
      for (const file of [`${name}.component.ts`, `${name}.component.html`, `${name}.component.scss`, `${name}.component.spec.ts`, "theme.ts", "README.md"]) {
        expect(existsSync(join(ROOT, folder, file)) ? "" : `${folder}/${file}`).toBe("");
      }
      expect(api.split(`from "./components/${name}/${name}.component"`)).toHaveLength(2);
    }
  });

  it("GU41: the six runtime files are only in shared, which imports nothing of the screen or the server", () => {
    const names = ["computed", "conditions", "limits", "safe-math", "schedule-data", "schema"];
    const found = ["src", "plugins/gen-ui/src"]
      .flatMap(files)
      .filter((file) => names.some((name) => file.endsWith(`/${name}.ts`) && /gen-?ui/.test(file)));
    expect(found.filter((file) => !file.startsWith(`${SHARED}/genui/`))).toEqual([]);
    expect(found.map((file) => file.split("/").pop()).sort()).toEqual(names.map((name) => `${name}.ts`));
    expect(files(SHARED).filter((file) => /from\s+["'][^"']*\/(ui|backend)\//.test(read(file)))).toEqual([]);
  });
});
