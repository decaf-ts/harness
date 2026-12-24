/**
 * Where the generated UI may be imported from: the core UI imports nothing of it, and what the application reads at
 * start from the plugin brings no component.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const sources = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|html)$/.test(file))
    .map((file) => `${folder}/${file}`);

/** The files of the repository an entry reaches by relative imports. */
function reached(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, from] of read(file).matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
    const next = `${relative(ROOT, resolve(ROOT, dirname(file), from!))}.ts`;
    if (existsSync(join(ROOT, next))) reached(next, seen);
  }
  return seen;
}

describe("the generated UI and its readers", () => {
  it("GU6: src/ui/harness imports nothing of the generated UI", () => {
    const found = sources("src/ui/harness").filter((file) =>
      /['"](@harness\/gen-ui|@decaf-ts\/harness-genui)|['"](\.\.\/)+gen-ui\//.test(read(file)),
    );
    expect(found).toEqual([]);
  });

  it("GU10: the shell entry exports the providers and reaches no component", () => {
    const shell = read("plugins/gen-ui/src/ui/shell.ts");
    expect(shell).toMatch(/export \{ provideGenui \}/);
    expect(shell).toMatch(/export \{ GENUI_ENGINE_SOURCE \}/);
    const files = [...reached("plugins/gen-ui/src/ui/shell.ts")];
    expect(files).toContain("plugins/gen-ui/src/ui/helpers/genui.config.ts");
    expect(files.filter((file) => /\.component\.ts$|\/components\//.test(file))).toEqual([]);
    expect(shell).not.toMatch(/from "@harness\/gen-ui"/);
    for (const [file, name] of [
      ["src/frontend/src/app/app.config.ts", "provideGenui"],
      ["plugins/files/src/ui/provide.ts", "GENUI_ENGINE_SOURCE"],
    ] as const) {
      expect(read(file)).toMatch(new RegExp(`import \\{ ${name} \\} from ['"]@decaf-ts/harness-genui/ui/shell['"]`));
    }
  });
});
