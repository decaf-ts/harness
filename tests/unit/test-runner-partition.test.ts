import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");
const UNIT = join(ROOT, "tests/unit");
const VITEST_UNIT_EXCLUDES = ["structure", "frontend", "plugins/gen-ui"].map((dir) =>
  join(UNIT, dir)
);

/** Every test file Jest's `testRegex` can select in the repository. */
function collectTestFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "upstream") continue;
      collectTestFiles(full, out);
    } else if (entry.isFile() && /\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function under(file: string, dir: string): boolean {
  const rel = relative(dir, file);
  return rel !== "" && !rel.startsWith("..") && !rel.startsWith(sep);
}

describe("Node test runner partition", () => {
  const jestConfig = createRequire(import.meta.url)(join(ROOT, "jest.config.cjs")) as {
    testRegex: string;
    testPathIgnorePatterns: string[];
  };
  const testRegex = new RegExp(jestConfig.testRegex);
  const jestIgnores = jestConfig.testPathIgnorePatterns.map(
    (pattern) => new RegExp(pattern.replace("<rootDir>", ROOT))
  );

  const testFiles = [
    ...collectTestFiles(join(ROOT, "tests")),
    ...readdirSync(join(ROOT, "plugins")).flatMap((name) => {
      const dir = join(ROOT, "plugins", name, "tests");
      try {
        return collectTestFiles(dir);
      } catch {
        return [];
      }
    }),
    ...collectTestFiles(join(ROOT, "harness-plugin-sdk", "tests")),
  ].filter((file) => !file.startsWith(join(ROOT, "src")));

  const jestRuns = (file: string): boolean =>
    testRegex.test(file) && !jestIgnores.some((pattern) => pattern.test(file));

  const vitestRuns = (file: string): boolean =>
    file.endsWith(".test.ts") &&
    under(file, UNIT) &&
    !VITEST_UNIT_EXCLUDES.some((dir) => under(file, dir));

  it("runs every Node test file in exactly one runner", () => {
    const none: string[] = [];
    const both: string[] = [];
    for (const file of testFiles) {
      const inJest = jestRuns(file);
      const inVitest = vitestRuns(file);
      if (!inJest && !inVitest) none.push(relative(ROOT, file));
      if (inJest && inVitest) both.push(relative(ROOT, file));
    }
    expect({ none, both }).toEqual({ none: [], both: [] });
  });

  it("imports vitest in every file the Vitest runner selects and in no file Jest selects", () => {
    const missingImport: string[] = [];
    const misplacedImport: string[] = [];
    for (const file of testFiles) {
      const importsVitest = /from\s+["']vitest["']/.test(readFileSync(file, "utf8"));
      if (vitestRuns(file) && !importsVitest) missingImport.push(relative(ROOT, file));
      if (jestRuns(file) && importsVitest) misplacedImport.push(relative(ROOT, file));
    }
    expect({ missingImport, misplacedImport }).toEqual({
      missingImport: [],
      misplacedImport: [],
    });
  });
});
