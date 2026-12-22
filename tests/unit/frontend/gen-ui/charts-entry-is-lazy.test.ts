import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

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
});
