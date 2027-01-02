import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { uiFolders } from "../../../support/ui-folders";

const ROOT = resolve(__dirname, "../../../..");

/**
 * The chart components: each is reached only through the lazy `/ui` entry of its plugin, never through its
 * `ui/shell`, which the last test holds.
 */
const LAZY = [
  "plugins/gen-ui/src/ui/components/chart/chart.component.ts",
  "plugins/gen-ui/src/ui/components/node/node.component.ts",
  "plugins/usage/src/ui/components/attribution/attribution.component.ts",
  "plugins/prompt-studio/src/ui/components/dashboard/dashboard.component.ts",
];

/**
 * The library charts entry imports the whole `echarts` package (1.2 MB). A value import of it anywhere in
 * the UI sources puts the engine in the first download and breaks the production size budget.
 */
describe("the library charts entry", () => {
  it("is only loaded on demand by the UI sources", () => {
    const eager = [...uiFolders(), "src/frontend/src"].flatMap((dir) =>
      (readdirSync(join(ROOT, dir), { recursive: true }) as string[])
        .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
        .map((file) => join(dir, file))
        .filter((file) =>
          /^\s*(?:import|export)\s+(?!type\b)[^;]*?["']@decaf-ts\/for-angular\/charts["']/m.test(
            readFileSync(join(ROOT, file), "utf8")
          )
        )
    );
    expect(eager.filter((file) => !LAZY.includes(file))).toEqual([]);
  });

  it("GU43: is not reached by what a plugin gives the application at start", () => {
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
    for (const folder of uiFolders()) if (existsSync(join(ROOT, folder, "shell.ts"))) walk(join(ROOT, folder, "shell.ts"));
    expect(seen.size).toBeGreaterThan(1);
    expect(reached).toEqual([]);
  });
});
