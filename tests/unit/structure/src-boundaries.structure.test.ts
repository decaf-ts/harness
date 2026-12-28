import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { uiFolders } from "../../support/ui-folders";

const ROOT = resolve(__dirname, "../../..");

/**
 * Read a repository-relative file as UTF-8.
 *
 * @param {string} path - repository-relative path.
 * @returns {string} the file contents.
 */
function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

/**
 * Read and parse a repository-relative JSON file.
 *
 * @param {string} path - repository-relative path.
 * @returns {any} the parsed document.
 */
function readJson(path: string): any {
  return JSON.parse(read(path));
}

/**
 * Drop PARITY.md's upstream-side references before scanning for old decaf
 * paths: the first cell of a mapping-table row names the vendored upstream
 * tree's own layout, and prose citations name `upstream` explicitly.
 *
 * @param {string} text - the PARITY.md contents.
 * @returns {string} the text with upstream-side references removed.
 */
function decafSideOfParity(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.includes("upstream"))
    .map((line) =>
      line.trimStart().startsWith("|")
        ? line.split("|").slice(2).join("|")
        : line
    )
    .join("\n");
}

/** Dependency and build/output directory names skipped at any depth. */
const SKIPPED_DIRS = new Set([
  ".angular",
  ".git",
  "build",
  "coverage",
  "dist",
  "lib",
  "node_modules",
  "out",
]);

/**
 * List every file below a repository-relative directory, skipping dependency
 * and build/output directories at any depth.
 *
 * @param {string} path - repository-relative directory.
 * @returns {string[]} repository-relative file paths.
 */
function walk(path: string): string[] {
  const out: string[] = [];
  const visit = (current: string) => {
    for (const entry of readdirSync(join(ROOT, current))) {
      const next = join(current, entry);
      if (statSync(join(ROOT, next)).isDirectory()) {
        if (SKIPPED_DIRS.has(entry)) continue;
        visit(next);
      } else out.push(next.split("\\").join("/"));
    }
  };
  visit(path);
  return out;
}

describe("src-boundaries structure", () => {
  it("C1 src/shared exports the shared contract set", async () => {
    const shared = await import("../../../src/shared");
    for (const name of [
      "HarnessError",
      "SessionNotFoundError",
      "ToolExecutionError",
      "LlmServiceError",
      "PluginLoadError",
      "asHarnessError",
      "Session",
      "SessionEvent",
      "SessionEventTypeRegistry",
      "sessionEventTypes",
      "deriveMessageFromEvent",
      "SessionProjectionFold",
      "projectSessionEvents",
      "projectSessionStats",
      "rebuildSessionProjections",
      "llmProvider",
    ]) {
      expect({ name, exported: typeof (shared as any)[name] !== "undefined" }).toEqual({
        name,
        exported: true,
      });
    }
  });

  it("C2 the moved modules no longer exist at the old paths", () => {
    for (const path of [
      "src/backend/core/errors.ts",
      "src/backend/core/session/models.ts",
      "src/backend/core/session/projections.ts",
      "src/backend/core/llm/decorators.ts",
    ]) {
      expect({ path, exists: existsSync(join(ROOT, path)) }).toEqual({
        path,
        exists: false,
      });
    }
  });

  it("C13 config lives in src/backend/core/config.ts with its helpers", async () => {
    expect(existsSync(join(ROOT, "src/backend/server/env.ts"))).toBe(false);
    expect(existsSync(join(ROOT, "src/backend/core/config.ts"))).toBe(true);
    const config = await import("../../../src/backend/core/config");
    for (const name of [
      "env",
      "HarnessServerEnvironment",
      "resolveToolGuardMode",
      "envStringArray",
      "expandHomePath",
      "resolveHarnessHome",
      "resolvePersistenceRoot",
      "harnessHomePath",
    ]) {
      expect({ name, exported: typeof (config as any)[name] !== "undefined" }).toEqual({
        name,
        exported: true,
      });
    }
  });

  it("C14 the Angular project lives in src/frontend/src", () => {
    expect(existsSync(join(ROOT, "src/client"))).toBe(false);
    for (const path of [
      "src/frontend/angular.json",
      "src/frontend/tsconfig.app.json",
      "src/frontend/src/main.ts",
      "src/frontend/src/app/runtime",
    ]) {
      expect({ path, exists: existsSync(join(ROOT, path)) }).toEqual({
        path,
        exists: true,
      });
    }
    expect(existsSync(join(ROOT, "src/frontend/src/app/core"))).toBe(false);
  });

  it("C17 the start script serves from src/frontend", () => {
    const start = readJson("package.json").scripts.start as string;
    expect(start).toContain("bin/ng-serve.mjs");
    expect(read("bin/ng-serve.mjs")).toContain("cd src/frontend && ng serve");
  });

  it("C18 root tsconfig and jest config do not cite src/client", () => {
    for (const path of ["tsconfig.json", "tsconfig.vitest.json", "vitest.config.ts", "vitest.coverage.config.ts", "vitest.package-coverage.config.ts"]) {
      expect({ path, cites: read(path).includes("src/client") }).toEqual({
        path,
        cites: false,
      });
    }
  });

  it("C19 the frontend package.json is only the sideEffects marker", () => {
    expect(readJson("src/frontend/package.json")).toEqual({
      private: true,
      sideEffects: true,
    });
  });

  it("C20 the CLI entry lives in src/backend/cli/bin.ts", () => {
    expect(existsSync(join(ROOT, "apps/cli"))).toBe(false);
    expect(existsSync(join(ROOT, "src/bin"))).toBe(false);
    expect(existsSync(join(ROOT, "src/backend/cli/bin.ts"))).toBe(true);
  });

  it("C22 Angular unit specs are .spec.ts beside their source", () => {
    expect(existsSync(join(ROOT, "tests/unit/client"))).toBe(false);
    // The harness UI components live in the plugin that owns them; their specs live beside them.
    const specs = [...walk("src/frontend/src"), ...uiFolders().flatMap((folder) => walk(folder))].filter(
      (path) => path.endsWith(".spec.ts")
    );
    expect(specs.length).toBeGreaterThan(50);
    // Explicit exception: a spec that deliberately covers a cross-component
    // concern (the chat icon sprite is shared,
    // so it has no single sibling source).
    const CROSS_COMPONENT_SPECS = new Set([
      "src/ui/agent/components/chat-icons-sprite.spec.ts",
      // The behaviour of a whole settings section: card, group, page and tabs together.
      "plugins/core/src/ui/components/settings/layout-contract.spec.ts",
    ]);
    for (const spec of specs) {
      if (CROSS_COMPONENT_SPECS.has(spec)) continue;
      const dir = relative(ROOT, resolve(join(ROOT, spec), ".."))
        .split("\\")
        .join("/");
      const sources = readdirSync(join(ROOT, dir)).filter(
        (entry) => entry.endsWith(".ts") && !entry.endsWith(".spec.ts")
      );
      expect({ spec, besideSource: sources.length > 0 }).toEqual({
        spec,
        besideSource: true,
      });
    }
  });

  it("C23 frontend integration tests live in tests/integration/frontend", () => {
    expect(existsSync(join(ROOT, "tests/integration/client"))).toBe(false);
    const files = walk("tests/integration/frontend");
    expect(files.some((path) => path.endsWith("harness-agent-chat-transport.test.ts"))).toBe(
      true
    );
    expect(files.some((path) => path.endsWith("files-i18n-dictionary.test.ts"))).toBe(
      true
    );
  });

  it("C25 src contains no test or spec files outside the Angular app", () => {
    const testFiles = walk("src").filter(
      (path) =>
        !path.startsWith("src/frontend/") &&
        !path.startsWith("src/ui/") &&
        (path.endsWith(".test.ts") || path.endsWith(".spec.ts"))
    );
    expect(testFiles).toEqual([]);
  });

  it("C26 the root API exports shared plus the plugin context types only", async () => {
    const root = await import("../../../src/index");
    expect(typeof (root as any).llmProvider).toBe("function");
    expect(typeof (root as any).HarnessError).toBe("function");
    for (const name of [
      "TaskService",
      "ProjectService",
      "BoardService",
      "BoardSourceRegistry",
      "SessionLogService",
    ]) {
      expect({ name, exported: name in (root as any) }).toEqual({
        name,
        exported: false,
      });
    }
    const source = read("src/index.ts");
    expect(source).toContain('export * from "./shared";');
    expect(source).toContain('from "./backend/plugins/types";');
    expect(source).not.toContain('"@decaf-ts/harness"');
  });

  it("C27 package version is 0.5.3", () => {
    expect(readJson("package.json").version).toBe("0.5.3");
  });

  it("C28 @example imports from the package root name exported symbols only", async () => {
    const root = await import("../../../src/index");
    const failures: Array<{ path: string; symbol: string }> = [];
    for (const path of walk("src").filter((entry) => entry.endsWith(".ts"))) {
      const lines = read(path).split("\n");
      let inExample = false;
      let inFence = false;
      let pending: string[] | null = null;
      for (const raw of lines) {
        const line = raw.replace(/^\s*\*\s?/, "");
        if (/^@example\b/.test(line)) {
          inExample = true;
          continue;
        }
        if (!inExample) continue;
        if (line.startsWith("```")) {
          if (inFence) inExample = false;
          inFence = !inFence;
          continue;
        }
        if (!inFence) continue;
        if (pending) {
          pending.push(line);
          if (line.includes('from "@decaf-ts/harness"')) {
            const statement = pending.join(" ");
            const body = statement.slice(
              statement.indexOf("import") + "import".length,
              statement.indexOf("from")
            );
            for (const symbol of body.replace(/[{}]/g, " ").split(",")) {
              const name = symbol.trim().replace(/^type\s+/, "");
              if (name && !(name in (root as any))) failures.push({ path, symbol: name });
            }
            pending = null;
          }
          continue;
        }
        if (/^import\b.*from "@decaf-ts\/harness";/.test(line)) {
          const body = line.slice(line.indexOf("{") + 1, line.indexOf("}"));
          for (const symbol of body.split(",")) {
            const name = symbol.trim().replace(/^type\s+/, "");
            if (name && !(name in (root as any))) failures.push({ path, symbol: name });
          }
        } else if (/^import\s*\{/.test(line)) {
          pending = [line];
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("C29 docs describe shared and frontend without the old paths", () => {
    for (const path of [
      "AGENTS.md",
      "src/backend/core/AGENTS.md",
      "PARITY.md",
      "README.md",
    ]) {
      const text = read(path);
      const decafSide = path === "PARITY.md" ? decafSideOfParity(text) : text;
      expect({ path, shared: text.includes("src/shared") }).toEqual({
        path,
        shared: true,
      });
      expect({ path, frontend: text.includes("frontend") }).toEqual({
        path,
        frontend: true,
      });
      expect({ path, oldClient: decafSide.includes("src/client") }).toEqual({
        path,
        oldClient: false,
      });
      expect({ path, oldBin: decafSide.includes("src/bin") }).toEqual({
        path,
        oldBin: false,
      });
    }
    expect(existsSync(join(ROOT, "src/frontend/AGENTS.md"))).toBe(true);
  });

  it("C30 e2e scripts do not cite src/client", () => {
    for (const path of walk("tests/e2e").filter((entry) => entry.endsWith(".mjs"))) {
      expect({ path, cites: read(path).includes("src/client") }).toEqual({
        path,
        cites: false,
      });
    }
  });
});
