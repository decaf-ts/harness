/**
 * @module harness/tests/unit/structure/plugin-rules
 * @description The rules of the structure of a plugin, read by `plugin-structure.test.ts`.
 * @summary Works over texts by path, so the repository and a fixture go through the same code. The contract of
 * decorators is `workdocs/ai/skills/harness-plugin/references/decorators.md`: change both together.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isBuiltin } from "node:module";
import { join, posix } from "node:path";
import * as ts from "typescript";

/** What each rule asks for. */
export const RULES = {
  readme: "a README.md at the root of the plugin",
  manifest: "decaf.plugin in package.json",
  "table-place": "@table only in a models folder",
  "shared-import": "shared/ imports no Angular, NestJS nor Node module, and nothing of ui/ or backend/",
  "ui-backend": "ui/ and backend/ do not import each other",
  "ui-frontend": "ui/ does not import src/frontend",
  agents: "an AGENTS.md when there is src/ui",
  shell: "src/ui/shell.ts, the light entry",
  plugin: "src/ui/plugin.ts, the class of the plugin",
  texts: "en.json and pt.json with the same keys",
  "server-tsconfig": "ui folders out of the server tsconfig.json",
  "public-api": "each component exported by src/ui/public-api.ts",
  "ui-export": "./ui in the exports of package.json",
  "angular-peers": "Angular only as optional peers",
  "frontend-paths": "the entries of the plugin in the frontend tsconfigs",
  "tailwind-source": "the ui folder in a @source of tailwind.css",
  "component-html": "the template in an .html beside the component",
  "component-spec": "a .component.spec.ts for each component",
  "component-readme": "a README.md in the folder of the component",
  "component-dynamic": "@Dynamic() on the component",
  "component-selector": "a selector that starts with ngx-decaf-harness-",
  "direct-form": "decorators, bases and names of models and layouts written directly, so that the rules can read them",
  "model-class": "@model on a class with @table or @uimodel, @uilayout and @model on a layout and its inner classes",
  "backend-expose": '@expose("never") on a backend model with @table',
  "shared-model": "no @uislot, @uichild, @uilayout, @uilayoutprop nor @uion... in a shared model",
  "backend-model": "no decorator of the screen in a backend model",
  "layout-position": "only @uislot on a position of a class that reaches HarnessLayoutModel",
  "layout-width": "@uilayoutprop only with @uielement, in an inner class",
  "one-per-position": "one of @uislot, @uielement and @uichild per position",
  "panel-class": "only @panel in ui/plugin.ts and ui/panels.ts, on the class, and on every class of panels.ts",
  "component-decorator": "no Decaf decorator on a component nor in ui/components, but @Dynamic",
  "handler-decorator": "no decorator in ui/handlers",
  "model-or-layout": "@uimodel or @uilayout on a class, never both",
  "unique-name": "names of models and layouts unique across the plugins and the application",
} as const;

export type Rule = keyof typeof RULES;

/** One thing to correct. `file` is a path of the repository. */
export interface Problem {
  plugin: string;
  file: string;
  line: number;
  rule: Rule;
  /** What has the problem, with no line, so that the table of pending work names it. */
  key: string;
  fix: string;
}

/** Problems still allowed, by plugin and rule: the `key` of each. */
export type Pending = Readonly<Record<string, Partial<Record<Rule, readonly string[]>>>>;

const FRONTEND = "src/frontend";
const TAILWIND = `${FRONTEND}/src/tailwind.css`;
const BROWSER_CONFIG = `${FRONTEND}/src/app/plugins/tsconfig.browser-app.json`;
const CONFIGS = [`${FRONTEND}/tsconfig.json`, `${FRONTEND}/tsconfig.spec.json`, BROWSER_CONFIG];

const SCREEN = /^(@decaf-ts\/ui-decorators(\/|$)|@decaf-ts\/harness-core\/ui\/slots$)/;
const DECAF = /^(@decaf-ts\/|@harness\/)/;
const DRAWN = ["uislot", "uielement", "uichild"];
const LAYOUT_ONLY = ["uislot", "uichild", "uilayout", "uilayoutprop"];
const MODEL = ["table", "model", "uimodel", "uilayout"];
const ANGULAR = /^(@angular\/|@ngx-translate\/|@ionic\/angular$|@decaf-ts\/for-angular$)/;
/** The side of a plugin a path is in, its own or of another plugin. */
const SIDE = /(?:^|\/)src\/(?:cli\/)?(shared|ui|backend)(?:\/|$)/;
/** A package only one side loads. */
const PACKAGE_SIDE = /^@decaf-ts\/harness-[^/]+\/(ui|backend)(?:\/|$)/;
/** The root entry of a plugin, by package: it exports its backend. `harness-plugin-sdk` is not a plugin. */
const PACKAGE_ROOT = /^@decaf-ts\/harness-(?!plugin-sdk$)[^/]+$/;
/** The same entry by a relative path, the `src/index.ts` of a plugin. */
const FILE_ROOT = /(^|\/)src(\/index(\.[jt]s)?)?\/?$/;
/** Written on a `@uislot` by the rule and by its proof. */
export const WIDTH = "the width goes in the options of @uislot: { layout: n }";
/** The providers plugin has a second entry, with a screen of its own. */
const UI = /^src\/(cli\/)?ui\//;

interface Decorator {
  /** Name in the package it comes from, whatever the file calls it. */
  name: string;
  from: string;
  /** The decorator as the file writes it. */
  written: string;
  line: number;
  args: readonly ts.Expression[];
}

interface Property {
  name: string;
  line: number;
  decorators: Decorator[];
}

interface ClassInfo {
  /** Empty in a class with no name of its own. */
  name: string;
  line: number;
  base?: string;
  /** The base as the file writes it. */
  written?: string;
  /** The base is what a call returns, `extends mix(Base)`. */
  called: boolean;
  decorators: Decorator[];
  properties: Property[];
  source: Source;
}

interface Source {
  plugin: string;
  /** Path inside the plugin. */
  path: string;
  file: string;
  node: ts.SourceFile;
  /** Local name to its origin. */
  names: Map<string, { name: string; from: string }>;
  modules: { from: string; line: number }[];
  classes: ClassInfo[];
  /** Classes closed by a call, `expose("never")(Row)`. */
  closed: string[];
}

/**
 * @description Reads what the rules need: the files of each plugin and the wiring of the application.
 * @param {string} root - root of the repository.
 * @returns {Map<string, string>} text by path; empty for a file only its existence matters.
 */
export function readRepository(root: string): Map<string, string> {
  const files = new Map<string, string>();
  const add = (file: string): void => {
    // A story and its spec sit beside the component they show: they are no part of the plugin (`stories.test.ts`).
    if (/\.stories(\.spec)?\.ts$/.test(file)) return;
    if (existsSync(join(root, file))) files.set(file, /\.(ts|json|css)$/.test(file) ? readFileSync(join(root, file), "utf8") : "");
  };
  const walk = (folder: string): void => {
    if (!existsSync(join(root, folder))) return;
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== "node_modules") walk(`${folder}/${entry.name}`);
      else if (entry.isFile()) add(`${folder}/${entry.name}`);
    }
  };
  for (const id of readdirSync(join(root, "plugins"))) {
    if (!statSync(join(root, "plugins", id)).isDirectory()) continue;
    for (const name of ["README.md", "AGENTS.md", "package.json", "tsconfig.json"]) add(`plugins/${id}/${name}`);
    walk(`plugins/${id}/src`);
  }
  [...CONFIGS, TAILWIND].forEach(add);
  // Of the application only the models matter, for their names.
  for (const folder of ["src/shared", "src/backend", "src/ui", `${FRONTEND}/src`])
    for (const file of readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })) {
      if (!file.endsWith(".ts") || file.endsWith(".spec.ts")) continue;
      const text = readFileSync(join(root, folder, file), "utf8");
      if (MODEL.some((name) => text.includes(`@${name}(`))) files.set(`${folder}/${file}`, text);
    }
  return files;
}

/** An expression without its casts and parentheses. */
const bare = (at: ts.Expression): ts.Expression =>
  ts.isAsExpression(at) || ts.isParenthesizedExpression(at) || ts.isNonNullExpression(at) || ts.isTypeAssertionExpression(at) || ts.isSatisfiesExpression(at)
    ? bare(at.expression)
    : at;

function parse(plugin: string, file: string, text: string): Source {
  const node = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const line = (at: ts.Node): number => node.getLineAndCharacterOfPosition(at.getStart()).line + 1;
  const source: Source = {
    plugin,
    path: plugin ? file.slice(`plugins/${plugin}/`.length) : file,
    file,
    node,
    names: new Map(),
    modules: [],
    classes: [],
    closed: [],
  };
  const nameOf = (at: ts.Expression): string => source.names.get(bare(at).getText())?.name ?? bare(at).getText();
  const decoratorsOf = (target: ts.HasDecorators): Decorator[] =>
    (ts.getDecorators(target) ?? []).map((decorator) => {
      const call = ts.isCallExpression(decorator.expression) ? decorator.expression : undefined;
      const local = (call?.expression ?? decorator.expression).getText();
      return { ...(source.names.get(local) ?? { name: local, from: "" }), written: local, line: line(decorator), args: call?.arguments ?? [] };
    });
  const visit = (at: ts.Node): void => {
    if (ts.isImportDeclaration(at) || ts.isExportDeclaration(at)) {
      if (at.moduleSpecifier && ts.isStringLiteral(at.moduleSpecifier)) {
        const from = at.moduleSpecifier.text;
        source.modules.push({ from, line: line(at) });
        const clause = ts.isImportDeclaration(at) ? at.importClause : undefined;
        const named = clause?.namedBindings;
        if (clause?.name) source.names.set(clause.name.text, { name: "default", from });
        if (named && ts.isNamespaceImport(named)) source.names.set(named.name.text, { name: "*", from });
        if (named && ts.isNamedImports(named))
          for (const { name, propertyName } of named.elements) source.names.set(name.text, { name: (propertyName ?? name).text, from });
      }
    } else if (ts.isImportTypeNode(at)) {
      if (ts.isLiteralTypeNode(at.argument) && ts.isStringLiteral(at.argument.literal)) source.modules.push({ from: at.argument.literal.text, line: line(at) });
    } else if (ts.isCallExpression(at) && at.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [from] = at.arguments;
      if (from && ts.isStringLiteralLike(from)) source.modules.push({ from: from.text, line: line(at) });
    } else if (ts.isCallExpression(at) && ts.isCallExpression(at.expression)) {
      const [flavour] = at.expression.arguments;
      if (nameOf(at.expression.expression) === "expose" && at.arguments[0] && flavour && ts.isStringLiteralLike(flavour) && flavour.text === "never")
        source.closed.push(nameOf(at.arguments[0]));
    } else if (ts.isClassLike(at)) {
      const extended = at.heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression;
      const base = extended?.getText();
      source.classes.push({
        name: ts.isClassDeclaration(at) ? (at.name?.text ?? "") : "",
        line: line(at.name ?? at),
        base: base && (source.names.get(base)?.name ?? base),
        written: base,
        called: !!extended && ts.isCallExpression(bare(extended)),
        decorators: decoratorsOf(at),
        properties: at.members
          .filter((member): member is ts.PropertyDeclaration | ts.AccessorDeclaration | ts.MethodDeclaration =>
            ts.isPropertyDeclaration(member) || ts.isAccessor(member) || ts.isMethodDeclaration(member))
          .map((member) => ({ name: member.name.getText(), line: line(member.name), decorators: decoratorsOf(member) })),
        source,
      });
    }
    ts.forEachChild(at, visit);
  };
  visit(node);
  return source;
}

/** The file a relative import reaches, with the `.js` of a compiled import read as `.ts`. */
function reach(source: Source, from: string, sources: Map<string, Source>): Source | undefined {
  const target = posix.join(posix.dirname(source.file), from).replace(/\.js$/, "");
  return sources.get(`${target}.ts`) ?? sources.get(`${target}/index.ts`);
}

/** Names a file exports, its re-exports followed. */
function exportsOf(source: Source, sources: Map<string, Source>, seen = new Set<Source>()): Set<string> {
  const found = new Set<string>();
  if (seen.has(source)) return found;
  seen.add(source);
  for (const statement of source.node.statements) {
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      const { exportClause, moduleSpecifier } = statement;
      if (exportClause && ts.isNamedExports(exportClause)) {
        for (const { name, isTypeOnly } of exportClause.elements) if (!isTypeOnly) found.add(name.text);
      } else if (!exportClause && moduleSpecifier && ts.isStringLiteral(moduleSpecifier)) {
        const next = moduleSpecifier.text.startsWith(".") ? reach(source, moduleSpecifier.text, sources) : undefined;
        if (next) for (const name of exportsOf(next, sources, seen)) found.add(name);
      }
    } else if (ts.isClassDeclaration(statement) && statement.name && statement.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)) {
      found.add(statement.name.text);
    }
  }
  return found;
}

/**
 * Why the rules cannot follow a name a file writes for a decorator, a base or a part; undefined when they can.
 * A decorator of the plugin's own, such as a validator, is right.
 */
function hidden(source: Source, written: string, sources: Map<string, Source>, seen = new Set<string>()): string | undefined {
  const [head, ...rest] = written.split(".");
  const origin = source.names.get(head!);
  const own = !origin || origin.from.startsWith(".");
  if (rest.length) return origin?.name === "*" && (own || DECAF.test(origin.from)) ? "it comes through a namespace import" : undefined;
  if (origin?.name === "default") return own || DECAF.test(origin.from) ? "it is a default import" : undefined;
  const file = origin ? (own ? reach(source, origin.from, sources) : undefined) : source;
  const name = origin?.name ?? written;
  if (!file || seen.has(`${file.file}#${name}`)) return undefined;
  seen.add(`${file.file}#${name}`);
  let everything: string | undefined;
  for (const statement of file.node.statements) {
    if (ts.isExportDeclaration(statement)) {
      // In the file that writes the name an export says nothing of where it comes from.
      if (!origin && file === source && seen.size === 1) continue;
      const from = statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) ? statement.moduleSpecifier.text : undefined;
      const clause = statement.exportClause;
      if (clause && ts.isNamedExports(clause)) {
        const found = clause.elements.find((element) => element.name.text === name);
        if (!found) continue;
        const inner = (found.propertyName ?? found.name).text;
        const target = from ?? file.names.get(inner)?.from;
        if (inner !== name || (target && DECAF.test(target))) return `${file.path} exports it again`;
        const next = target ? reach(file, target, sources) : undefined;
        return next && lookup(next, inner, sources, seen);
      }
      if (from && DECAF.test(from)) everything = `${file.path} exports its whole package again`;
      const next = !clause && from?.startsWith(".") ? reach(file, from, sources) : undefined;
      everything ??= next && lookup(next, name, sources, seen);
    } else if (ts.isVariableStatement(statement) || ts.isFunctionDeclaration(statement)) {
      const nodes: readonly ts.NamedDeclaration[] = ts.isFunctionDeclaration(statement) ? [statement] : statement.declarationList.declarations;
      const declared = nodes.find((node) => node.name?.getText() === name);
      if (!declared) continue;
      let screen = false;
      const visit = (at: ts.Node): void => {
        if (ts.isIdentifier(at) && SCREEN.test(file.names.get(at.text)?.from ?? "")) screen = true;
        ts.forEachChild(at, visit);
      };
      visit(declared);
      return screen ? `${file.path} wraps a decorator of the screen` : undefined;
    } else if (ts.isClassDeclaration(statement) && statement.name?.text === name) return undefined;
  }
  return everything;
}

/** {@link hidden} for a name another file asks this one for. */
const lookup = (file: Source, name: string, sources: Map<string, Source>, seen: Set<string>): string | undefined =>
  hidden({ ...file, names: new Map([[name, { name, from: `./${posix.basename(file.file, ".ts")}` }]]) }, name, sources, seen);

/** Whether the server compiles a file, by the `files`, `include` and `exclude` of its tsconfig. */
function compiles(config: { files?: string[]; include?: string[]; exclude?: string[] } | undefined, path: string): boolean {
  const matches = (pattern: string, deep: boolean): boolean => {
    const glob = pattern.replace(/^\.\/|\/$/g, "");
    return posix.matchesGlob(path, glob) || (deep && posix.matchesGlob(path, `${glob}/**`));
  };
  if (config?.files?.some((file) => posix.normalize(file) === path)) return true;
  // A folder stands for all in it; `src/*` in `include` is only what is directly there.
  const included = config?.include ? config.include.some((pattern) => matches(pattern, !/[*?][^/]*$/.test(pattern))) : !config?.files;
  return included && !(config?.exclude ?? []).some((pattern) => matches(pattern, true));
}

/** Every key of a dictionary, as a dotted path. */
const keysOf = (value: unknown, path = ""): string[] =>
  value && typeof value === "object"
    ? Object.entries(value).flatMap(([key, inner]) => keysOf(inner, path ? `${path}.${key}` : key))
    : [path];

/**
 * @description Checks every plugin of a set of files.
 * @param {ReadonlyMap<string, string>} files - text by path, as {@link readRepository} gives.
 * @returns {Problem[]} what to correct; empty when every plugin follows the rules.
 */
export function checkPlugins(files: ReadonlyMap<string, string>): Problem[] {
  const problems: Problem[] = [];
  const add = (rule: Rule, plugin: string, file: string, line: number, key: string, fix: string): void => {
    problems.push({ rule, plugin, file, line, key, fix });
  };
  const ids = [...new Set([...files.keys()].filter((file) => file.startsWith("plugins/")).map((file) => file.split("/")[1]!))];
  const json = (file: string): any => (files.has(file) ? ts.parseConfigFileTextToJson(file, files.get(file)!).config : undefined);
  const sources = new Map<string, Source>();
  for (const [file, text] of files)
    if (file.endsWith(".ts") && !file.endsWith(".spec.ts")) sources.set(file, parse(file.startsWith("plugins/") ? file.split("/")[1]! : "", file, text));

  const classes = new Map<string, ClassInfo[]>();
  for (const { classes: own } of sources.values()) for (const info of own) if (info.name) classes.set(info.name, [...(classes.get(info.name) ?? []), info]);
  /** The class of that name, the one of the same plugin first. */
  const find = (name: string | undefined, plugin: string): ClassInfo | undefined => {
    const found = classes.get(name ?? "") ?? [];
    return found.find(({ source }) => source.plugin === plugin) ?? found[0];
  };
  const reaches = (info: ClassInfo | undefined, target: string): boolean => {
    for (const seen = new Set<ClassInfo>(); info && !seen.has(info); info = find(info.base, info.source.plugin)) {
      seen.add(info);
      if (info.base === target) return true;
    }
    return false;
  };
  const isLayout = (info?: ClassInfo): boolean => reaches(info, "HarnessLayoutModel");
  const isModel = (info?: ClassInfo): boolean => reaches(info, "Model") || isLayout(info);
  // A `/**/` of a glob, inside quotes, is not a comment.
  const tailwind = (files.get(TAILWIND) ?? "").replace(/("[^"\n]*")|\/\*[\s\S]*?\*\//g, "$1");
  const configs = CONFIGS.map((file) => ({ file, paths: json(file)?.compilerOptions?.paths ?? {} }));

  for (const id of ids) {
    const root = `plugins/${id}`;
    const missing = (rule: Rule, path: string, fix: string): void => {
      if (!files.has(`${root}/${path}`)) add(rule, id, `${root}/${path}`, 1, path, fix);
    };
    const own = [...sources.values()].filter(({ plugin }) => plugin === id);
    const manifest = json(`${root}/package.json`) ?? {};
    const inManifest = (rule: Rule, fix: string, text = ""): void => {
      const at = text ? (files.get(`${root}/package.json`) ?? "").split("\n").findIndex((row) => row.includes(`"${text}"`)) : 0;
      add(rule, id, `${root}/package.json`, Math.max(at, 0) + 1, text || "package.json", fix);
    };

    missing("readme", "README.md", "write what the plugin does and how to configure it");
    if (!manifest.decaf?.plugin?.id) inManifest("manifest", "declare decaf.plugin with the id, the capabilities and the entry");
    for (const { path, file, modules } of own) {
      const side = SIDE.exec(path)?.[1];
      for (const { from, line } of modules) {
        const target = from.startsWith(".") ? SIDE.exec(posix.join(posix.dirname(path), from))?.[1] : from.startsWith("@harness/") ? "ui" : PACKAGE_SIDE.exec(from)?.[1];
        const key = `${path} imports ${from}`;
        if (side === "shared" && (isBuiltin(from) || /^@(nestjs|angular)\/|^@decaf-ts\/for-(angular|nest)(\/|$)/.test(from) || target === "ui" || target === "backend"))
          add("shared-import", id, file, line, key, `${from}: both sides load shared/, move what needs it to backend/ or ui/, and a type both need to shared/`);
        if ((side === "ui" && target === "backend") || (side === "backend" && target === "ui"))
          add("ui-backend", id, file, line, key, `${from}: put what both sides need in shared/`);
        if (side === "ui" && /^(?:\.\.\/)+(?:src\/)?frontend(?:\/|$)/.test(from))
          add("ui-frontend", id, file, line, key, `${from}: the application imports the plugin UI, never the reverse`);
        const whole = from.startsWith(".") ? FILE_ROOT.test(posix.join(posix.dirname(path), from)) : PACKAGE_ROOT.test(from);
        if (whole && (side === "shared" || side === "ui")) {
          const name = from.startsWith(".") ? "@decaf-ts/harness-<id>" : from;
          const entries = side === "ui" ? `${name}/shared or ${name}/ui` : `${name}/shared`;
          add(side === "ui" ? "ui-backend" : "shared-import", id, file, line, key, `${from}: the root entry exports backend/, import ${entries}`);
        }
      }
    }

    const folders = [...new Set(own.map(({ path }) => UI.exec(path)?.[0]).filter((folder): folder is string => !!folder))];
    if (!folders.length) continue;
    missing("agents", "AGENTS.md", "write the guide of the plugin for who changes it");
    missing("shell", "src/ui/shell.ts", "export the plugin class from this entry, which imports no component");
    // The core is the base the others extend.
    if (id !== "core") missing("plugin", "src/ui/plugin.ts", "export the class that extends HarnessPlugin");
    for (const folder of folders) {
      const texts = `${folder}i18n/`;
      if ([...files.keys()].some((file) => file.startsWith(`${root}/${texts}`))) {
        const [en, pt] = ["en", "pt"].map((language) => json(`${root}/${texts}${language}.json`));
        for (const [language, mine, theirs] of [["en", en, pt], ["pt", pt, en]] as const) {
          const present = new Set(keysOf(mine ?? {}));
          const absent = keysOf(theirs ?? {}).filter((key) => key && !present.has(key));
          if (!mine || absent.length) add("texts", id, `${root}/${texts}${language}.json`, 1, `${texts}${language}.json`, `add ${mine ? absent.join(", ") : "the file"}`);
        }
      }
      const compiled = own.find(({ path }) => path.startsWith(folder) && compiles(json(`${root}/tsconfig.json`), path));
      if (compiled)
        add("server-tsconfig", id, `${root}/tsconfig.json`, 1, folder.slice(0, -1), `add "${folder.slice(0, -1)}" to exclude: Angular compiles it, not the server (it takes ${compiled.path})`);
    }

    const components = own
      .filter(({ path }) => UI.test(path))
      .flatMap(({ classes: found }) => found)
      .flatMap((info) => info.decorators.filter(({ name, from }) => name === "Component" && from === "@angular/core").map((decorator) => ({ info, decorator })));
    if (!components.length) continue;
    const entry = sources.get(`${root}/src/ui/public-api.ts`);
    const exported = entry ? exportsOf(entry, sources) : new Set<string>();
    if (!manifest.exports?.["./ui"]) inManifest("ui-export", 'add "./ui" to exports', "exports");
    for (const name of Object.keys(manifest.dependencies ?? {}).filter((name) => ANGULAR.test(name)))
      inManifest("angular-peers", `move ${name} from dependencies to peerDependencies, optional in peerDependenciesMeta`, name);
    for (const name of new Set(["@angular/core", ...Object.keys(manifest.peerDependencies ?? {}).filter((name) => ANGULAR.test(name))]))
      if (!manifest.peerDependencies?.[name] || !manifest.peerDependenciesMeta?.[name]?.optional)
        inManifest("angular-peers", `declare ${name} in peerDependencies and optional in peerDependenciesMeta`, name);
    // A reference plugin is an example to copy: the application does not load it.
    if (manifest.decaf?.plugin?.reference !== true) {
      for (const { file, paths } of configs) {
        // `plugin-list.test.ts` checks the shell entry in the config of the build.
        for (const name of [`${manifest.name}/ui`, ...(file === BROWSER_CONFIG ? [] : [`${manifest.name}/ui/shell`])])
          if (!(paths[name] ?? []).some((path: string) => files.has(posix.join(FRONTEND, path))))
            add("frontend-paths", id, file, 1, `${posix.basename(file)} ${name}`, `add "${name}" to paths, with the file of the entry`);
      }
      for (const folder of folders)
        if (components.some(({ info }) => info.source.path.startsWith(folder)) && !tailwind.includes(`@source "../../../${root}/${folder}`))
          add("tailwind-source", id, TAILWIND, 1, folder.slice(0, -1), `add @source "../../../${root}/${folder}**/*.{html,ts}";`);
    }
    const withSpec = new Set<string>();
    for (const { info, decorator } of components) {
      const { file } = info.source;
      const problem = (rule: Rule, fix: string): void => add(rule, id, file, info.line, info.name, `${info.name}: ${fix}`);
      const options = decorator.args[0] && bare(decorator.args[0]);
      const option = (name: string): ts.Expression | undefined =>
        options && ts.isObjectLiteralExpression(options)
          ? options.properties.find((property): property is ts.PropertyAssignment => ts.isPropertyAssignment(property) && property.name.getText() === name)?.initializer
          : undefined;
      if (!exported.has(info.name)) problem("public-api", entry ? "export it from src/ui/public-api.ts" : "create src/ui/public-api.ts and export it there");
      const url = option("templateUrl");
      if (option("template") || !url || !ts.isStringLiteralLike(url) || !files.has(posix.join(posix.dirname(file), url.text)))
        problem("component-html", "put the template in its own .html and name it in templateUrl");
      if (withSpec.has(file)) problem("component-spec", "move it to a folder of its own, with its .component.spec.ts");
      else if (!files.has(file.replace(/\.ts$/, ".spec.ts"))) problem("component-spec", `write ${posix.basename(file, ".ts")}.spec.ts`);
      withSpec.add(file);
      if (!files.has(`${posix.dirname(file)}/README.md`)) problem("component-readme", "write the README.md of its folder");
      if (!info.decorators.some(({ name }) => name === "Dynamic")) problem("component-dynamic", "add @Dynamic(), or the engine does not find it by selector");
      const selector = option("selector");
      if (!selector || !ts.isStringLiteralLike(selector)) problem("component-selector", "write the selector as a literal");
      else if (!selector.text.startsWith("ngx-decaf-harness-")) problem("component-selector", `rename ${selector.text} to ngx-decaf-harness-...`);
    }
  }

  const everyClass = [...sources.values()].flatMap(({ classes: own }) => own);
  const has = (info: ClassInfo, name: string): Decorator | undefined => info.decorators.find((decorator) => decorator.name === name && DECAF.test(decorator.from));
  const named = new Map<string, ClassInfo>();
  // The application comes first: its names are taken.
  for (const info of everyClass) if (!info.source.plugin && MODEL.some((name) => has(info, name))) named.set(info.name, info);
  for (const info of everyClass) {
    const { source } = info;
    const { path } = source;
    if (!source.plugin) continue;
    const label = info.name || path;
    const at = (rule: Rule, line: number, part: string, fix: string): void =>
      add(rule, source.plugin, source.file, line, part ? `${label}${part.startsWith("@") ? " " : "."}${part}` : label, `${label}: ${fix}`);
    const onClass = (name: string): Decorator | undefined => has(info, name);
    const parts = info.properties.flatMap((property) => property.decorators.map((decorator) => ({ ...decorator, part: `${property.name} @${decorator.name}` })));
    const all = [...info.decorators.map((decorator) => ({ ...decorator, part: `@${decorator.name}` })), ...parts];

    // A form the reader cannot follow would escape the rules below, so it is refused, and they wait for it.
    const forms = [
      ...all.map(({ written, line, part }) => ({ written, line, part })),
      ...(info.written ? [{ written: info.written, line: info.line, part: "@extends" }] : []),
      ...all
        .filter(({ name, from, args }) => name === "uislot" && SCREEN.test(from) && args[0])
        .map(({ args, line, part }) => ({ written: bare(args[0]!).getText(), line, part })),
    ].flatMap((form) => {
      const why = hidden(source, form.written, sources);
      return why ? [{ ...form, why }] : [];
    });
    // A call hides what the base is; a mixin of a component is no business of these rules.
    if (info.called && (/Model\b/.test(info.written!) || /(^|\/)(layout|models)\//.test(path) || MODEL.some(onClass)))
      forms.push({ written: info.written!, line: info.line, part: "@extends", why: "a call is the base" });
    for (const { written, line, part, why } of forms) at("direct-form", line, part, `write ${written} directly, imported by its name from where it is declared: ${why}`);
    const nameless = !info.name && (all.length > 0 || isModel(info));
    if (nameless) at("direct-form", info.line, "", "write it directly, as a class declaration with a name: the rules read no other form");
    if (forms.length || nameless) continue;

    const table = onClass("table");
    if (table && !path.split("/").slice(0, -1).includes("models")) at("table-place", table.line, "", "move it to a models folder");
    if ((table || onClass("uimodel")) && !onClass("model")) at("model-class", info.line, "@model", "add @model()");
    const both = onClass("uimodel") && onClass("uilayout");
    if (both) at("model-or-layout", both.line, "", "keep @uimodel or @uilayout, one erases the other");
    if (MODEL.some(onClass)) {
      const first = named.get(info.name);
      if (first) at("unique-name", info.line, "", `rename it, ${first.source.file}:${first.line} has the same name`);
      else named.set(info.name, info);
    }

    if (/^src\/(cli\/)?shared\/(.+\/)?models\//.test(path))
      for (const { name, line, part } of all.filter(({ name, from }) => (LAYOUT_ONLY.includes(name) || name.startsWith("uion")) && DECAF.test(from)))
        at("shared-model", line, part, `remove @${name}, it belongs to a layout in ui/layout`);
    if (/^src\/(cli\/)?backend\//.test(path)) {
      if (/\/models\//.test(path) || table || onClass("model"))
        for (const { name, line, part } of all.filter(({ from }) => SCREEN.test(from)))
          at("backend-model", line, part, `remove @${name}; a model a screen shows goes in shared/models`);
      const exposed = onClass("expose")?.args[0];
      const closed =
        (exposed && ts.isStringLiteralLike(exposed) && exposed.text === "never") ||
        [...sources.values()].some((other) => other.plugin === source.plugin && other.closed.includes(info.name));
      if (table && !closed) at("backend-expose", info.line, "", 'add @expose("never"), or a generated route writes the row around the checks of the service');
    }

    if (!UI.test(path)) continue;
    const inside = path.replace(UI, "");
    if (/^(plugin|panels)\.ts$/.test(inside)) {
      for (const { name, line, part } of all.filter(({ part }) => part !== "@panel"))
        at("panel-class", line, part, `remove @${name}, only @panel on the class is read here`);
      if (inside === "panels.ts" && !onClass("panel")) at("panel-class", info.line, "", "add @panel, or move the class to another file");
    }
    if (inside.startsWith("components/") || info.decorators.some(({ name, from }) => name === "Component" && from === "@angular/core"))
      for (const { name, line, part } of all.filter(({ name, from }) => DECAF.test(from) && name !== "Dynamic"))
        at("component-decorator", line, part, `remove @${name}; a model goes in shared/models or ui/layout`);
    if (inside.startsWith("handlers/"))
      for (const { name, line, part } of all) at("handler-decorator", line, part, `remove @${name}; a handler only extends its base class`);

    const drawnOf = ({ decorators }: Property): Decorator[] => decorators.filter(({ name, from }) => DRAWN.includes(name) && SCREEN.test(from));
    const drawsLayout = isModel(info) && !onClass("uimodel") && (isLayout(info) || inside.startsWith("layout/") || info.properties.some((property) => drawnOf(property).length));
    if (drawsLayout || onClass("uilayout"))
      for (const name of ["uilayout", "model"]) if (!onClass(name)) at("model-class", info.line, `@${name}`, `add @${name}(${name === "model" ? "" : "tag, columns"})`);
    /** What a position draws. A class the plugins do not have comes from a library: a component. */
    const kindOf = ({ name, args }: Decorator, owner: ClassInfo): string => {
      if (name !== "uislot") return name === "uichild" ? "model" : "component";
      const local = args[0] ? bare(args[0]).getText() : "";
      return isModel(find(owner.source.names.get(local)?.name ?? local, owner.source.plugin)) ? "model" : "component";
    };
    for (const property of info.properties) {
      const drawn = drawnOf(property);
      const on = (name: string): boolean => drawn.some((decorator) => decorator.name === name);
      for (const { name, from, line } of property.decorators) {
        const part = `${property.name} @${name}`;
        if (name === "uilayoutprop" && SCREEN.test(from)) {
          if (on("uislot") || isLayout(info)) at("layout-width", line, part, `${property.name}: ${WIDTH}`);
          else if (!on("uielement")) at("layout-width", line, part, `${property.name}: @uilayoutprop is the pair of @uielement; with @uichild the width goes in its props: { col: n }`);
        } else if (name !== "uislot" && isLayout(info)) at("layout-position", line, part, `${property.name}: replace @${name} by @uislot(Component | Model)`);
      }
      if (drawn.length > 1) at("one-per-position", drawn[1]!.line, property.name, `${property.name}: keep one of ${drawn.map(({ name }) => `@${name}`).join(", ")}`);
      if (!drawn.length) continue;
      const seen = new Set([info]);
      for (let base = find(info.base, source.plugin); base && !seen.has(base); base = find(base.base, base.source.plugin)) {
        seen.add(base);
        const [above] = base.properties.filter(({ name }) => name === property.name).flatMap(drawnOf);
        if (!above) continue;
        const [theirs, mine] = [kindOf(above, base), kindOf(drawn[0]!, info)];
        if (theirs !== mine) at("one-per-position", drawn[0]!.line, property.name, `${property.name}: ${base.name} gives a ${theirs} and this class a ${mine}, give the same kind`);
        break;
      }
    }
  }
  return problems;
}

/**
 * @description Compares the problems found with the ones still allowed, one by one: a new one does not hide behind
 * an old one that was corrected.
 * @param {readonly Problem[]} problems - what {@link checkPlugins} found.
 * @param {Pending} pending - keys allowed by plugin and rule.
 * @returns {string[]} one message for each difference; empty when the table is exact.
 */
export function compare(problems: readonly Problem[], pending: Pending): string[] {
  const messages: string[] = [];
  const plugins = new Set([...Object.keys(pending), ...problems.map(({ plugin }) => plugin)]);
  for (const plugin of [...plugins].sort()) {
    if (pending[plugin] && !Object.keys(pending[plugin]).length) messages.push(`${plugin}: nothing pending, take it out of the table`);
    for (const rule of Object.keys(RULES) as Rule[]) {
      const allowed = pending[plugin]?.[rule];
      const left = [...(allowed ?? [])];
      for (const { file, line, key, fix } of problems.filter((problem) => problem.plugin === plugin && problem.rule === rule)) {
        const index = left.indexOf(key);
        if (index < 0) messages.push(`${plugin}: ${rule} (${RULES[rule]})\n  ${file}:${line} ${fix}`);
        else left.splice(index, 1);
      }
      if (left.length || allowed?.length === 0) messages.push([`${plugin}: ${rule} is right now, take it out of the table`, ...left].join("\n  "));
    }
  }
  return messages;
}
