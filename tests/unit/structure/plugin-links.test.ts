/**
 * @module harness/tests/unit/structure/plugin-links.test
 * @description The links between plugins: the ones of `evidence/MAP.md` and no new one. A link is a plugin's product
 * source (specs and stories apart) importing a name of another plugin; the core takes none.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import ts from "typescript";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");

/** The links of `evidence/MAP.md`, as `from -> to`. */
const ALLOWED = new Set([
  "agents -> chat", // slice 7b of the agents plan: the chat's agent source, bound through the chat light entry
  "browser -> side-panel",
  "chat -> gen-ui",
  "files -> chat", // only in undrawn/at-file-composer: the wrapper of the chat composer
  "files -> gen-ui",
  "files -> git",
  "files -> open-in-app",
  "files -> side-panel",
  "git -> files",
  "git -> open-in-app", // the Worktrees settings section: Open in with the installed applications
  "git -> providers",
  "git -> side-panel",
  "prompt-studio -> chat", // model picker and shared model favourites
  "providers -> chat",
  "remote -> side-panel", // opens the terminal tab with the missing program's command typed, not run
  "terminal -> side-panel",
  "voice -> chat",
  "workspaces -> chat",
  "workspaces -> files",
  "workspaces -> open-in-app",
  "workspaces -> side-panel",
]);

const plugins = readdirSync(join(ROOT, "plugins"))
  .filter((id) => existsSync(join(ROOT, "plugins", id, "package.json")))
  .filter((id) => existsSync(join(ROOT, "plugins", id, "src")));
const byPackage = new Map<string, string>();
for (const id of plugins) {
  const manifest = JSON.parse(readFileSync(join(ROOT, "plugins", id, "package.json"), "utf8")) as { name?: string };
  if (manifest.name) byPackage.set(manifest.name, id);
}

function files(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(folder, entry.name)) : [join(folder, entry.name)]
  );
}

/** Every module specifier of a product file: static and type-only imports, re-exports and `import()`. */
function specifiers(file: string): string[] {
  const text = readFileSync(file, "utf8");
  if (file.endsWith(".html")) {
    return [...text.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map((match) => match[1]);
  }
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      found.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      found.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function links(): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  for (const id of plugins) {
    for (const file of files(join(ROOT, "plugins", id, "src"))) {
      if (!/\.(ts|html)$/.test(file) || /\.(spec|stories)\.ts$/.test(file)) continue;
      for (const spec of specifiers(file)) {
        const packageName = /^(@decaf-ts\/harness-[a-z0-9-]+)/.exec(spec)?.[1];
        let target = packageName ? byPackage.get(packageName) : undefined;
        if (!target && spec.startsWith(".")) {
          const own = /^plugins\/([^/]+)\//.exec(normalize(join(dirname(file), spec)).slice(ROOT.length + 1));
          target = own?.[1];
        }
        if (!target || target === id) continue;
        const key = `${id} -> ${target}`;
        if (!found.has(key)) found.set(key, new Set());
        found.get(key)!.add(file.slice(ROOT.length + 1));
      }
    }
  }
  return new Map([...found].map(([key, value]) => [key, [...value].sort()]));
}

describe("the links between plugins", () => {
  const actual = links();

  it("no plugin takes a new one", () => {
    // Every plugin may take the core; the list holds the links between the other plugins.
    const fresh = [...actual.keys()].filter((key) => !key.endsWith(" -> core") && !ALLOWED.has(key));
    expect(fresh.map((key) => `${key} (${actual.get(key)!.slice(0, 3).join(", ")})`)).toEqual([]);
  });

  it("holds no link of the list that is gone", () => {
    const gone = [...ALLOWED].filter((key) => !actual.has(key));
    expect(gone).toEqual([]);
  });

  it("the core takes none", () => {
    expect([...actual.entries()].filter(([key]) => key.startsWith("core -> ")).map(([key, where]) => `${key} (${where.join(", ")})`)).toEqual([]);
  });
});
