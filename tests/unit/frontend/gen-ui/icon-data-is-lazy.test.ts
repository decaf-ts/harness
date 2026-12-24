import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const UI = resolve(__dirname, "../../../../plugins/gen-ui/src/ui");
const FULL = join(UI, "components/icon/data/icon-data-full.ts");

/** The whole icon set is about 1 MB: only an `import()` may bring it. */
describe("the whole icon set", () => {
  it("is out of what the UI entry imports, and one dynamic import reaches it", () => {
    const seen = new Set<string>();
    const dynamic: string[] = [];
    const at = (file: string, specifier: string): string => `${resolve(dirname(file), specifier)}.ts`;
    const walk = (file: string): void => {
      if (seen.has(file) || !existsSync(file)) return;
      seen.add(file);
      const source = readFileSync(file, "utf8");
      for (const [, specifier] of source.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?from\s+)?["'](\.[^"']+)["']/gm)) {
        walk(at(file, specifier!));
      }
      for (const [, specifier] of source.matchAll(/import\(\s*["'](\.[^"']+)["']\s*\)/g)) dynamic.push(at(file, specifier!));
    };
    walk(join(UI, "public-api.ts"));

    expect(seen).toContain(join(UI, "components/icon/data/icon-data.ts"));
    expect(seen).not.toContain(FULL);
    expect(dynamic.filter((file) => file === FULL)).toHaveLength(1);
  });
});
