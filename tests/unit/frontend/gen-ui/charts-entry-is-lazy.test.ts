import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../../..");

/**
 * The library charts entry imports the whole `echarts` package (1.2 MB). A value import of it anywhere in
 * the UI sources puts the engine in the first download and breaks the production size budget.
 */
describe("the library charts entry", () => {
  it("is only loaded on demand by the UI sources", () => {
    const eager = ["src/ui", "src/frontend/src"].flatMap((dir) =>
      (readdirSync(join(ROOT, dir), { recursive: true }) as string[])
        .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
        .map((file) => join(dir, file))
        .filter((file) =>
          /^\s*(?:import|export)\s+(?!type\b)[^;]*?["']@decaf-ts\/for-angular\/charts["']/m.test(
            readFileSync(join(ROOT, file), "utf8")
          )
        )
    );
    expect(eager).toEqual([]);
  });

  it("GU43: is not reached by what the plugin gives the application at start", () => {
    const seen = new Set<string>();
    const reached: string[] = [];
    const walk = (file: string): void => {
      if (seen.has(file)) return;
      seen.add(file);
      const source = readFileSync(file, "utf8");
      if (/from\s+["']@decaf-ts\/for-angular\/charts["']/.test(source)) reached.push(file);
      for (const [, type, specifier] of source.matchAll(/(?:import|export)\s+(type\s)?[^;'"]*?from\s+["'](\.[^"']+)["']/g)) {
        if (type) continue;
        const base = resolve(dirname(file), specifier);
        const next = [`${base}.ts`, join(base, "index.ts")].find((candidate) => existsSync(candidate));
        if (next) walk(next);
      }
    };
    walk(join(ROOT, "plugins/gen-ui/src/ui/shell.ts"));
    expect(seen.size).toBeGreaterThan(1);
    expect(reached).toEqual([]);
  });
});
