/**
 * A plugin is compiled apart from the harness: its backend may use the harness
 * types, but no value import may reach `@decaf-ts/harness` or one of its
 * subpaths. Such an import fails the plugin build (TS6059, the source lies
 * outside the plugin `rootDir`) or cannot resolve from the built module.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const HARNESS = /^@decaf-ts\/harness(?:\/|$)/;

/** One value import of the harness package, with the line it starts on. */
interface Finding {
  file: string;
  line: number;
  specifier: string;
  what: string;
}

function isHarness(specifier: string): boolean {
  return HARNESS.test(specifier);
}

function stringLiteral(value: ts.Expression): string | undefined {
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
    return value.text;
  }
  return undefined;
}

/**
 * List the runtime (non-type) imports of `@decaf-ts/harness` in one source.
 * Type-only imports, type-only named bindings and type-only re-exports pass.
 */
function harnessValueImports(text: string, file: string): Finding[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const findings: Finding[] = [];
  const add = (node: ts.Node, specifier: string, what: string): void => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    findings.push({ file, line: line + 1, specifier, what });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      if (isHarness(specifier)) {
        const clause = node.importClause;
        if (!clause) {
          add(node, specifier, "side-effect import");
        } else if (!clause.isTypeOnly) {
          const named = clause.namedBindings;
          const namedValue =
            named === undefined
              ? false
              : ts.isNamespaceImport(named)
                ? true
                : named.elements.length === 0 ||
                  named.elements.some((element) => !element.isTypeOnly);
          if (clause.name !== undefined || namedValue) {
            add(node, specifier, "value import");
          }
        }
      }
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const specifier = node.moduleSpecifier.text;
      if (isHarness(specifier) && !node.isTypeOnly) {
        const clause = node.exportClause;
        const runtime =
          clause === undefined
            ? true
            : ts.isNamespaceExport(clause)
              ? true
              : clause.elements.length === 0 ||
                clause.elements.some((element) => !element.isTypeOnly);
        if (runtime) add(node, specifier, "value re-export");
      }
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const specifier = node.arguments[0] && stringLiteral(node.arguments[0]);
      if (specifier !== undefined && isHarness(specifier)) {
        add(node, specifier, "dynamic value import");
      }
    } else if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require"
    ) {
      const specifier = node.arguments[0] && stringLiteral(node.arguments[0]);
      if (specifier !== undefined && isHarness(specifier)) {
        add(node, specifier, "require of the harness");
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
}

function sourceFiles(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .flatMap((entry) => {
      const path = join(folder, entry);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return /\.[cm]?tsx?$/.test(entry) && !/\.d\.[cm]?ts$/.test(entry) ? [path] : [];
    })
    .sort();
}

function scannedFolders(): string[] {
  const plugins = join(ROOT, "plugins");
  const folders = readdirSync(plugins)
    .map((name) => join(plugins, name, "src", "backend"))
    .filter((folder) => existsSync(folder));
  folders.push(join(ROOT, "harness-plugin-sdk", "src"));
  return folders;
}

describe("plugin backends do not import the harness by value", () => {
  it("catches the by-value forms and allows type-only imports", () => {
    const forms = [
      'import { x } from "@decaf-ts/harness/shared";',
      'import "@decaf-ts/harness/shared";',
      'import x from "@decaf-ts/harness";',
      'import * as x from "@decaf-ts/harness/llm";',
      'import { type A, x } from "@decaf-ts/harness/shared";',
      'export { x } from "@decaf-ts/harness/shared";',
      'export * from "@decaf-ts/harness/shared";',
      'const x = await import("@decaf-ts/harness/shared");',
      'const x = require("@decaf-ts/harness/shared");',
    ];
    for (const text of forms) {
      expect(harnessValueImports(text, "probe.ts").length, text).toBeGreaterThan(0);
    }
    const allowed = [
      'import type { HarnessError } from "@decaf-ts/harness";',
      'import type { LlmCore } from "@decaf-ts/harness/llm";',
      'import { type HarnessError } from "@decaf-ts/harness";',
      'export type { HarnessError } from "@decaf-ts/harness/shared";',
      'export { type HarnessError } from "@decaf-ts/harness/shared";',
      'import { x } from "@decaf-ts/harness-plugin-sdk";',
    ];
    for (const text of allowed) {
      expect(harnessValueImports(text, "probe.ts"), text).toEqual([]);
    }
  });

  it("no plugin backend or the plugin SDK imports @decaf-ts/harness by value", () => {
    const findings = scannedFolders().flatMap((folder) =>
      sourceFiles(folder).flatMap((path) =>
        harnessValueImports(readFileSync(path, "utf8"), relative(ROOT, path))
      )
    );
    expect(
      findings.map(({ file, line, specifier, what }) => `${file}:${line} ${what} of ${specifier}`)
    ).toEqual([]);
  });
});
