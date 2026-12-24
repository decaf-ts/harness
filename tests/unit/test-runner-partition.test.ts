import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, matchesGlob, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import vitestConfig from "../../vitest.config";

const ROOT = join(__dirname, "../..");

/** Every Node test file under the repository test roots. */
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

/**
 * Paths that may still name Jest, each with its reason. The guard reads every
 * tracked text file; an entry here covers the whole file.
 */
const JEST_FILE_EXCEPTIONS: ReadonlyArray<{ file: string; reason: string }> = [
  {
    file: "tests/unit/test-runner-partition.test.ts",
    reason: "this guard names Jest to forbid it elsewhere",
  },
  {
    file: "package-lock.json",
    reason: "keeps jest as a transitive dependency of @decaf-ts/for-testing",
  },
  {
    file: "tests/unit/parity/baseline-inventory.test.ts",
    reason: "test title kept unchanged; assertions now reject Jest from the scripts",
  },
  {
    file: "tests/unit/structure/src-boundaries.structure.test.ts",
    reason: "test title kept unchanged; assertions now scan the Vitest configs",
  },
  {
    file: "UPSTREAM_REFS.md",
    reason: "historical upstream reference heading, not a test or coverage instruction",
  },
  {
    file: "plugins/open-with/src/backend/discovery.ts",
    reason: "plugin source comment; plugin code is not changed by this task",
  },
  {
    file: "src/frontend/src/app/services/harness-recovery.contract.ts",
    reason: "source comment; src is not changed by this task",
  },
  {
    file: "src/ui/agent/UNUSED.md",
    reason: "historical removal note under src, which this task does not change",
  },
  {
    file: "src/ui/harness/testing/harness-ui-testing.ts",
    reason: "Angular test helper comment; src is not changed by this task",
  },
  {
    file: "src/ui/harness/workspaces/workspace-session-model.ts",
    reason: "command-word regex mentions jest as a literal; src is not changed by this task",
  },
  {
    file: ".idea/runConfigurations/All Tests.run.xml",
    reason: "JetBrains Jest run configuration; not run by tests or CI",
  },
  {
    file: ".idea/runConfigurations/All_Tests.xml",
    reason: "JetBrains Jest run configuration; not run by tests or CI",
  },
  {
    file: ".idea/runConfigurations/Bundling_Tests.run.xml",
    reason: "JetBrains Jest run configuration; not run by tests or CI",
  },
  {
    file: ".idea/runConfigurations/Integration_Tests.run.xml",
    reason: "JetBrains Jest run configuration; not run by tests or CI",
  },
  {
    file: ".idea/runConfigurations/Unit Tests.run.xml",
    reason: "JetBrains Jest run configuration; not run by tests or CI",
  },
];

/** Directories outside the repository's own test/runtime code, with reasons. */
const JEST_DIRECTORY_EXCEPTIONS: ReadonlyArray<{ dir: string; reason: string }> = [
  { dir: "workdocs/ai/", reason: "agent history; never edited by this task" },
  { dir: "upstream/", reason: "vendored reference-only snapshot; never edited" },
  {
    dir: "plugins/creator/tools/.vendor/",
    reason: "vendored encrypted with-ai package; not this repository's code",
  },
];

const JEST_PATH_EXCEPTIONS: ReadonlyArray<{ path: string; reason: string }> = [
  {
    path: ".github/workflows/jest-coverage.yaml",
    reason: "workflow file name kept by the task so existing badges and links resolve",
  },
];

/** The workflow file name and the report action name are the allowed uses. */
function onlyKeptWorkflowNames(line: string): boolean {
  const stripped = line
    .replace(/jest-coverage-report-action/g, "")
    .replace(/jest-coverage\.yaml/g, "");
  return !/\bjest\b/i.test(stripped);
}

describe("Node test runner partition", () => {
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

  const vitestTest = vitestConfig.test ?? {};
  const projects = (
    (vitestTest as { projects?: Array<{ test?: { include?: string | string[]; exclude?: string | string[] } }> }).projects ?? [
      vitestTest,
    ]
  ).map((project) => {
    const config = ("test" in project && project.test ? project.test : project) as {
      include?: string | string[];
      exclude?: string | string[];
    };
    return {
      include: ([] as string[]).concat(config.include ?? []),
      exclude: ([] as string[]).concat(config.exclude ?? []),
    };
  });
  const vitestRuns = (file: string): boolean => {
    const rel = relative(ROOT, file).split(sep).join("/");
    return projects.some(
      (project) =>
        project.include.some((glob) => matchesGlob(rel, glob)) &&
        !project.exclude.some((glob) => matchesGlob(rel, glob))
    );
  };

  it("runs every Node test file in the Vitest runner", () => {
    const outside: string[] = [];
    for (const file of testFiles) {
      if (!vitestRuns(file)) outside.push(relative(ROOT, file));
    }
    expect(outside).toEqual([]);
  });

  it("imports vitest in every file the Vitest runner selects", () => {
    const missingImport: string[] = [];
    for (const file of testFiles) {
      const importsVitest = /from\s+["']vitest["']/.test(readFileSync(file, "utf8"));
      if (vitestRuns(file) && !importsVitest) missingImport.push(relative(ROOT, file));
    }
    expect(missingImport).toEqual([]);
  });

  it("names Jest in no tracked file, script or manifest outside the documented exceptions", () => {
    const tracked = execFileSync("git", ["ls-files", "-z"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\0")
      .filter(Boolean);
    const exceptedFiles = new Set(JEST_FILE_EXCEPTIONS.map((entry) => entry.file));
    const exceptedPaths = new Set(JEST_PATH_EXCEPTIONS.map((entry) => entry.path));
    const pathOffenders = tracked.filter(
      (file) =>
        /jest/i.test(file) &&
        !exceptedPaths.has(file) &&
        !JEST_DIRECTORY_EXCEPTIONS.some((entry) => file.startsWith(entry.dir))
    );
    const contentOffenders: string[] = [];
    for (const file of tracked) {
      if (exceptedFiles.has(file)) continue;
      if (
        JEST_DIRECTORY_EXCEPTIONS.some((entry) => file.startsWith(entry.dir))
      ) {
        continue;
      }
      if (!statSync(join(ROOT, file)).isFile()) continue;
      const buffer = readFileSync(join(ROOT, file));
      if (buffer.includes(0)) continue;
      const lines = buffer.toString("utf8").split(/\r?\n/);
      lines.forEach((line, index) => {
        if (!/\bjest\b/i.test(line)) return;
        if (onlyKeptWorkflowNames(line)) return;
        contentOffenders.push(`${file}:${index + 1}`);
      });
    }
    expect({ pathOffenders, contentOffenders }).toEqual({
      pathOffenders: [],
      contentOffenders: [],
    });
  });
});
