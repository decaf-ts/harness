/**
 * @module harness/tests/unit/structure/tags-held.test
 * @description A component drawn only by its tag (a model, a layout, a `tag:` text) still has to be taken by class. In a
 * package with `"sideEffects": false`, as the core, the production build drops a class nobody imports and reports nothing.
 * The test walks the imports as the bundler does, from `main.ts` (the first load) and from each `import()` (an entry that
 * arrives later), and asks that the class of every written tag is kept by the first load or by an entry that has the file
 * where the tag is written. A class of a package with the flag is kept only by a name that is used, whoever imports it: a
 * re-export, a bare import, an unused import and `import type` do not. Files the application never reaches draw nothing and are not judged.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const APP = join(ROOT, "src/frontend");
const MAIN = "src/frontend/src/main.ts";
const TAG = /ngx-decaf-harness-[a-z0-9-]+/g;

/** Uses (`tag in file`) that reading alone cannot decide, each with the reason. */
const UNDECIDED: Record<string, string> = {
  "ngx-decaf-harness-terminal in plugins/chat/src/ui/components/attachment-input/attachment-input.component.ts":
    "a CSS selector for `closest()`, where a paste is left alone: it draws nothing, and a terminal that is not there matches nothing",
};

const options = ts.parseJsonConfigFileContent(
  ts.readConfigFile(join(APP, "tsconfig.json"), ts.sys.readFile).config,
  ts.sys,
  APP,
).options;

type Sources = Map<string, string>;

interface Module {
  /** Local name to where it comes from; `name` is `*` for a namespace. */
  imports: Map<string, { from: string; name: string }>;
  reexports: { from: string; name: string; as: string }[];
  stars: string[];
  /** `export { a as b }` of a local or imported name. */
  renamed: Map<string, string>;
  declared: Set<string>;
  exported: Set<string>;
  /** Names read as values, out of imports, exports and types. */
  used: Set<string>;
  bare: string[];
  lazy: string[];
  components: { selector: string; name: string }[];
  tags: string[];
}

const cache = new Map<string, Module>();

/** The source file of the repository a specifier leads to, if any. */
function target(spec: string, from: string): string | undefined {
  const found = ts.resolveModuleName(spec, join(ROOT, from), options, ts.sys).resolvedModule?.resolvedFileName;
  if (!found || found.includes("/node_modules/") || found.endsWith(".d.ts")) return undefined;
  const file = relative(ROOT, found);
  return /^(src|plugins)\/.*\.ts$/.test(file) ? file : undefined;
}

function parse(file: string, overrides: Sources): Module {
  const override = overrides.get(file);
  const cached = override === undefined ? cache.get(file) : undefined;
  if (cached) return cached;
  const text = override ?? readFileSync(join(ROOT, file), "utf8");
  const module: Module = {
    imports: new Map(), reexports: [], stars: [], renamed: new Map(), declared: new Set(), exported: new Set(),
    used: new Set(), bare: [], lazy: [], components: [], tags: [],
  };
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const add = (spec: string, list: string[]): void => {
    const to = target(spec, file);
    if (to) list.push(to);
  };
  const tags = (value: string): void => void module.tags.push(...(value.match(TAG) ?? []));

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const to = target((node.moduleSpecifier as ts.StringLiteral).text, file);
      const clause = node.importClause;
      if (!to || clause?.isTypeOnly) return;
      if (!clause) return void module.bare.push(to);
      if (clause.name) module.imports.set(clause.name.text, { from: to, name: "default" });
      const bindings = clause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) module.imports.set(bindings.name.text, { from: to, name: "*" });
      else
        for (const one of bindings?.elements ?? [])
          if (!one.isTypeOnly) module.imports.set(one.name.text, { from: to, name: (one.propertyName ?? one.name).text });
      return;
    }
    if (ts.isExportDeclaration(node)) {
      if (node.isTypeOnly) return;
      const spec = node.moduleSpecifier as ts.StringLiteral | undefined;
      const to = spec && target(spec.text, file);
      if (spec && !to) return;
      const clause = node.exportClause;
      if (!clause) return void module.stars.push(to!);
      if (ts.isNamespaceExport(clause)) return void module.reexports.push({ from: to!, name: "*", as: clause.name.text });
      for (const one of clause.elements) {
        if (one.isTypeOnly) continue;
        const name = (one.propertyName ?? one.name).text;
        if (to) module.reexports.push({ from: to, name, as: one.name.text });
        else module.renamed.set(one.name.text, name);
      }
      return;
    }
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
    if (ts.isHeritageClause(node)) {
      if (node.token === ts.SyntaxKind.ExtendsKeyword) node.types.forEach((type) => visit(type.expression));
      return;
    }
    if (ts.isTypeNode(node)) return;
    if (ts.isClassDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node) || ts.isEnumDeclaration(node)) {
      const name = node.name && ts.isIdentifier(node.name) ? node.name.text : undefined;
      if (name) {
        module.declared.add(name);
        const owner = ts.isVariableDeclaration(node) ? node.parent.parent : node;
        if (ts.canHaveModifiers(owner) && ts.getModifiers(owner)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
          module.exported.add(name);
      }
      ts.forEachChild(node, (child) => (child === node.name ? undefined : visit(child)));
      return;
    }
    if (ts.isPropertyAssignment(node) && node.name.getText() === "selector") {
      let owner: ts.Node = node;
      while (owner.parent && !ts.isClassDeclaration(owner)) owner = owner.parent;
      const value = node.initializer;
      if (ts.isClassDeclaration(owner) && owner.name && ts.isStringLiteralLike(value)) {
        for (const selector of value.text.match(TAG) ?? []) module.components.push({ selector, name: owner.name.text });
        return;
      }
    }
    if (ts.isPropertyAssignment(node) && node.name.getText() === "templateUrl" && ts.isStringLiteralLike(node.initializer)) {
      const html = join(dirname(file), node.initializer.text);
      tags((overrides.get(html) ?? readFileSync(join(ROOT, html), "utf8")).replace(/<!--[\s\S]*?-->/g, ""));
    }
    // `components` of a plugin names the selectors of the screens a page places by hand: the host takes the class the
    // page imported, so this list draws no tag.
    if (
      ts.isPropertyDeclaration(node) &&
      node.name.getText() === "components" &&
      node.initializer &&
      ts.isArrayLiteralExpression(node.initializer) &&
      node.initializer.elements.every((element) => ts.isStringLiteralLike(element))
    )
      return;
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [spec] = node.arguments;
      if (spec && ts.isStringLiteralLike(spec)) add(spec.text, module.lazy);
      return;
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
      tags(node.text);
    if (ts.isIdentifier(node)) module.used.add(node.text);
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  if (override === undefined) cache.set(file, module);
  return module;
}

const flags = new Map<string, boolean>();

/** Whether the nearest `package.json` says the bundler may drop what no name uses. */
function droppable(file: string): boolean {
  let folder = dirname(join(ROOT, file));
  while (!existsSync(join(folder, "package.json"))) folder = dirname(folder);
  if (!flags.has(folder))
    flags.set(folder, JSON.parse(readFileSync(join(folder, "package.json"), "utf8")).sideEffects === false);
  return flags.get(folder)!;
}

/** What one load keeps: the files that run and the names (`file#name`) they keep; `lazy` collects its `import()`s. */
function load(entry: string, overrides: Sources) {
  const files = new Set<string>();
  const names = new Set<string>();
  const lazy = new Set<string>();

  const file = (path: string): void => {
    if (files.has(path)) return;
    files.add(path);
    const module = parse(path, overrides);
    module.lazy.forEach((to) => lazy.add(to));
    for (const [local, { from, name }] of module.imports)
      if (module.used.has(local)) keep(from, name);
    for (const { name } of module.components) if (module.used.has(name)) names.add(`${path}#${name}`);
    if (!droppable(path)) {
      // Without the flag, a file that runs keeps all it declares, and runs what it re-exports. What it takes from a
      // package with the flag is still kept only by a name that is used.
      module.components.forEach(({ name }) => names.add(`${path}#${name}`));
      [...module.bare, ...module.stars, ...module.reexports.map((one) => one.from)].filter((to) => !droppable(to)).forEach(file);
    }
  };

  /** Keeps one name of a module, following re-exports to the file that declares it. */
  const keep = (path: string, name: string, seen = new Set<string>()): void => {
    if (seen.has(`${path}#${name}`)) return;
    seen.add(`${path}#${name}`);
    if (name === "*") return all(path, seen);
    const module = parse(path, overrides);
    if (!droppable(path)) file(path);
    const local = module.renamed.get(name) ?? name;
    if (module.declared.has(local)) {
      names.add(`${path}#${local}`);
      return file(path);
    }
    const imported = module.imports.get(local);
    if (imported) return keep(imported.from, imported.name, seen);
    for (const one of module.reexports) if (one.as === name) keep(one.from, one.name, seen);
    for (const star of module.stars) keep(star, name, seen);
  };

  /** A namespace, as an `import()` gives it, keeps every export. */
  const all = (path: string, seen = new Set<string>()): void => {
    const module = parse(path, overrides);
    if (!droppable(path)) file(path);
    for (const name of [...module.exported, ...module.renamed.keys(), ...module.reexports.map((one) => one.as)])
      keep(path, name, seen);
    for (const star of module.stars) {
      if (seen.has(`${star}#*`)) continue;
      seen.add(`${star}#*`);
      all(star, seen);
    }
  };

  if (entry === MAIN) file(entry);
  else all(entry);
  return { files, names, lazy };
}

/** Each written tag nobody keeps, as `tag in file`. */
function unheld(overrides: Sources = new Map()) {
  const first = load(MAIN, overrides);
  const loads = [first];
  const queue = [...first.lazy];
  const entries = new Set<string>();
  while (queue.length) {
    const entry = queue.pop()!;
    if (entries.has(entry)) continue;
    entries.add(entry);
    const next = load(entry, overrides);
    loads.push(next);
    queue.push(...next.lazy);
  }

  const classes = new Map<string, string[]>();
  for (const folder of ["plugins", "src"])
    for (const name of readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })) {
      const path = `${folder}/${name}`;
      if (!/^(plugins\/[^/]+\/src\/(.*\/)?ui|src\/ui|src\/frontend\/src)\/.*(?<!\.spec|\.stories|\.test|\.d)\.ts$/.test(path)) continue;
      if (path.includes("node_modules")) continue;
      for (const { selector, name: owner } of parse(path, overrides).components)
        classes.set(selector, [...(classes.get(selector) ?? []), `${path}#${owner}`]);
    }

  const found = new Set<string>();
  const judged = new Set<string>();
  for (const path of new Set(loads.flatMap((one) => [...one.files]))) {
    for (const tag of parse(path, overrides).tags) {
      if (`${tag} in ${path}` in UNDECIDED) continue;
      judged.add(tag);
      const drawing = loads.filter((one) => one === first || one.files.has(path));
      if (!(classes.get(tag) ?? []).some((key) => drawing.some((one) => one.names.has(key)))) found.add(`${tag} in ${path}`);
    }
  }
  return { found: [...found].sort(), judged, entries };
}

describe("a component drawn by its tag is taken by its class", () => {
  const form = "plugins/core/src/ui/components/settings/form/form.component.ts";
  const section = "ngx-decaf-harness-settings-section";

  // `form` is the only file that takes the class of `section`: the last two cases break that one import.
  it("holds for every tag the application reaches", () => {
    const { found, judged, entries } = unheld();
    expect(found).toEqual([]);
    // The walk did reach the application: the tags of the core and of the entries that arrive later.
    expect(judged).toContain(section);
    expect(judged.size).toBeGreaterThan(50);
    expect(entries.size).toBeGreaterThan(5);
  });

  it("names the tag when the only import of the class goes away", () => {
    const source = readFileSync(join(ROOT, form), "utf8");
    const broken = source
      .replace(/^import \{ DcfHarnessSettingsSectionComponent \}.*$/m, "")
      .replace(/\bDcfHarnessSettingsSectionComponent\b,?/g, "");
    expect(broken).not.toBe(source);
    expect(unheld(new Map([[form, broken]])).found.join("\n")).toContain(section);
  });

  it("asks a file outside the core to use what it imports from it", () => {
    const page = "src/frontend/src/app/pages/settings/SettingsPage.ts";
    const source = readFileSync(join(ROOT, page), "utf8");
    const broken = source.replace(/(?<!import[^;]*)\bHarnessBrandingAssetRowComponent\b,?/g, "");
    expect(broken).not.toBe(source);
    expect(unheld(new Map([[page, broken]])).found.join("\n")).toContain("ngx-decaf-harness-branding-asset-row");
  });

  it("does not take a re-export for an import", () => {
    const source = readFileSync(join(ROOT, form), "utf8");
    const broken = source
      .replace(/^import \{ DcfHarnessSettingsSectionComponent \}.*$/m, 'export { DcfHarnessSettingsSectionComponent } from "../section/section.component";')
      .replace(/(?<!\{ )\bDcfHarnessSettingsSectionComponent\b,?/g, "");
    expect(unheld(new Map([[form, broken]])).found.join("\n")).toContain(section);
  });
});
