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
  "shared-import": "shared/ imports no Angular, NestJS nor Node module",
  "ui-backend": "ui/ and backend/ do not import each other",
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
  "component-html": "an .html beside the component",
  "component-spec": "a .component.spec.ts beside the component",
  "component-readme": "a README.md in the folder of the component",
  "component-dynamic": "@Dynamic() on the component",
  "component-selector": "a selector that starts with ngx-decaf-harness-",
  "shared-model": "no @uislot, @uichild, @uilayout nor @uilayoutprop in a shared model",
  "backend-model": "no decorator of the screen in a backend model",
  "layout-position": "only @uislot on a position of a class that reaches HarnessLayoutModel",
  "layout-width": "no @uilayoutprop on a position of @uislot nor of the main layout",
  "one-per-position": "one of @uislot, @uielement and @uichild per position",
  "panel-class": "only @panel in ui/plugin.ts and ui/panels.ts, on the class",
  "component-decorator": "no Decaf decorator in ui/components but @Dynamic",
  "handler-decorator": "no decorator in ui/handlers",
  "model-or-layout": "@uimodel or @uilayout on a class, never both",
  "unique-name": "names of models and layouts unique across the plugins",
} as const;

export type Rule = keyof typeof RULES;

/** One thing to correct. `file` is a path of the repository. */
export interface Problem {
  plugin: string;
  file: string;
  line: number;
  rule: Rule;
  fix: string;
}

/** Problems still allowed, by plugin and rule. */
export type Pending = Readonly<Record<string, Partial<Record<Rule, number>>>>;

const FRONTEND = "src/frontend";
const TAILWIND = `${FRONTEND}/src/tailwind.css`;
const BROWSER_CONFIG = `${FRONTEND}/src/app/plugins/tsconfig.browser-app.json`;
const CONFIGS = [`${FRONTEND}/tsconfig.json`, `${FRONTEND}/tsconfig.spec.json`, BROWSER_CONFIG];

const SCREEN = /^(@decaf-ts\/ui-decorators(\/|$)|@harness\/slots$)/;
const DECAF = /^(@decaf-ts\/|@harness\/)/;
const DRAWN = ["uislot", "uielement", "uichild"];
const LAYOUT_ONLY = ["uislot", "uichild", "uilayout", "uilayoutprop"];
const MODEL = ["table", "model", "uimodel", "uilayout"];
const ANGULAR = /^(@angular\/|@ngx-translate\/|@ionic\/angular$|@decaf-ts\/for-angular$)/;
/** The providers plugin has a second entry, with a screen of its own. */
const UI = /^src\/(cli\/)?ui\//;

interface Decorator {
  /** Name in the package it comes from, whatever the file calls it. */
  name: string;
  from: string;
  line: number;
  args: readonly ts.Expression[];
}

interface Property {
  name: string;
  line: number;
  decorators: Decorator[];
}

interface ClassInfo {
  name: string;
  line: number;
  base?: string;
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
}

/**
 * @description Reads what the rules need: the files of each plugin and the wiring of the application.
 * @param {string} root - root of the repository.
 * @returns {Map<string, string>} text by path; empty for a file only its existence matters.
 */
export function readRepository(root: string): Map<string, string> {
  const files = new Map<string, string>();
  const add = (file: string): void => {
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
  return files;
}

function parse(plugin: string, file: string, text: string): Source {
  const node = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const line = (at: ts.Node): number => node.getLineAndCharacterOfPosition(at.getStart()).line + 1;
  const source: Source = {
    plugin,
    path: file.slice(`plugins/${plugin}/`.length),
    file,
    node,
    names: new Map(),
    modules: [],
    classes: [],
  };
  const decoratorsOf = (target: ts.HasDecorators): Decorator[] =>
    (ts.getDecorators(target) ?? []).map((decorator) => {
      const call = ts.isCallExpression(decorator.expression) ? decorator.expression : undefined;
      const local = (call?.expression ?? decorator.expression).getText();
      return { ...(source.names.get(local) ?? { name: local, from: "" }), line: line(decorator), args: call?.arguments ?? [] };
    });
  const visit = (at: ts.Node): void => {
    if (ts.isImportDeclaration(at) || ts.isExportDeclaration(at)) {
      if (at.moduleSpecifier && ts.isStringLiteral(at.moduleSpecifier)) {
        const from = at.moduleSpecifier.text;
        source.modules.push({ from, line: line(at) });
        const named = ts.isImportDeclaration(at) ? at.importClause?.namedBindings : undefined;
        if (named && ts.isNamedImports(named))
          for (const { name, propertyName } of named.elements) source.names.set(name.text, { name: (propertyName ?? name).text, from });
      }
    } else if (ts.isCallExpression(at) && at.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [from] = at.arguments;
      if (from && ts.isStringLiteralLike(from)) source.modules.push({ from: from.text, line: line(at) });
    } else if (ts.isClassDeclaration(at) && at.name) {
      const base = at.heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression.getText();
      source.classes.push({
        name: at.name.text,
        line: line(at.name),
        base: base && (source.names.get(base)?.name ?? base),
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
  const add = (rule: Rule, plugin: string, file: string, line: number, fix: string): void => {
    problems.push({ rule, plugin, file, line, fix });
  };
  const ids = [...new Set([...files.keys()].filter((file) => file.startsWith("plugins/")).map((file) => file.split("/")[1]!))];
  const json = (file: string): any => (files.has(file) ? ts.parseConfigFileTextToJson(file, files.get(file)!).config : undefined);
  const sources = new Map<string, Source>();
  for (const [file, text] of files)
    if (file.startsWith("plugins/") && file.endsWith(".ts") && !file.endsWith(".spec.ts")) sources.set(file, parse(file.split("/")[1]!, file, text));

  const classes = new Map<string, ClassInfo[]>();
  for (const { classes: own } of sources.values()) for (const info of own) classes.set(info.name, [...(classes.get(info.name) ?? []), info]);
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
  const configs = CONFIGS.map((file) => ({ file, paths: json(file)?.compilerOptions?.paths ?? {} }));

  for (const id of ids) {
    const root = `plugins/${id}`;
    const has = (path: string): boolean => files.has(`${root}/${path}`);
    const missing = (rule: Rule, path: string, fix: string): void => {
      if (!has(path)) add(rule, id, `${root}/${path}`, 1, fix);
    };
    const own = [...sources.values()].filter(({ plugin }) => plugin === id);
    const manifest = json(`${root}/package.json`) ?? {};
    const inManifest = (rule: Rule, fix: string, text = ""): void => {
      const at = text ? (files.get(`${root}/package.json`) ?? "").split("\n").findIndex((row) => row.includes(`"${text}"`)) : 0;
      add(rule, id, `${root}/package.json`, Math.max(at, 0) + 1, fix);
    };

    missing("readme", "README.md", "write what the plugin does and how to configure it");
    if (!manifest.decaf?.plugin?.id) inManifest("manifest", "declare decaf.plugin with the id, the capabilities and the entry");
    for (const { path, file, modules } of own) {
      const side = /^src\/(?:cli\/)?(shared|ui|backend)\//.exec(path)?.[1];
      const other = side === "ui" ? "backend" : side === "backend" ? "ui" : undefined;
      for (const { from, line } of modules) {
        if (side === "shared" && (isBuiltin(from) || /^@(nestjs|angular)\/|^@decaf-ts\/for-(angular|nest)(\/|$)/.test(from)))
          add("shared-import", id, file, line, `${from}: both sides load shared/, move what needs it to backend/ or ui/`);
        const target = from.startsWith(".") ? posix.join(posix.dirname(path), from) : from;
        if (other && (from.startsWith(".") ? new RegExp(`^src/(cli/)?${other}(/|$)`) : new RegExp(`^@decaf-ts/harness-[^/]+/${other}(/|$)`)).test(target))
          add("ui-backend", id, file, line, `${from}: put what both sides need in shared/`);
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
          if (!mine || absent.length) add("texts", id, `${root}/${texts}${language}.json`, 1, `add ${mine ? absent.join(", ") : "the file"}`);
        }
      }
      const excluded: string[] = json(`${root}/tsconfig.json`)?.exclude ?? [];
      if (!excluded.some((path) => folder.startsWith(`${path.replace(/^\.\/|\/(\*\*(\/\*)?)?$/g, "")}/`)))
        add("server-tsconfig", id, `${root}/tsconfig.json`, 1, `add "${folder.slice(0, -1)}" to exclude: Angular compiles it, not the server`);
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
            add("frontend-paths", id, file, 1, `add "${name}" to paths, with the file of the entry`);
      }
      for (const folder of folders)
        if (components.some(({ info }) => info.source.path.startsWith(folder)) && !files.get(TAILWIND)?.includes(`@source "../../../${root}/${folder}`))
          add("tailwind-source", id, TAILWIND, 1, `add @source "../../../${root}/${folder}**/*.{html,ts}";`);
    }
    for (const { info, decorator } of components) {
      const { file } = info.source;
      const problem = (rule: Rule, fix: string): void => add(rule, id, file, info.line, `${info.name}: ${fix}`);
      if (!exported.has(info.name)) problem("public-api", entry ? "export it from src/ui/public-api.ts" : "create src/ui/public-api.ts and export it there");
      if (!files.has(file.replace(/\.ts$/, ".html"))) problem("component-html", "put the template in its own .html");
      if (!files.has(file.replace(/\.ts$/, ".spec.ts"))) problem("component-spec", `write ${posix.basename(file, ".ts")}.spec.ts`);
      if (!files.has(`${posix.dirname(file)}/README.md`)) problem("component-readme", "write the README.md of its folder");
      if (!info.decorators.some(({ name }) => name === "Dynamic")) problem("component-dynamic", "add @Dynamic(), or the engine does not find it by selector");
      const [options] = decorator.args;
      const selector = options && ts.isObjectLiteralExpression(options)
        ? options.properties.find((property): property is ts.PropertyAssignment => ts.isPropertyAssignment(property) && property.name.getText() === "selector")?.initializer
        : undefined;
      if (!selector || !ts.isStringLiteralLike(selector) || !selector.text.startsWith("ngx-decaf-harness-"))
        problem("component-selector", `rename ${selector?.getText() ?? "the missing selector"} to ngx-decaf-harness-...`);
    }
  }

  const named = new Map<string, ClassInfo>();
  for (const info of [...sources.values()].flatMap(({ classes: own }) => own)) {
    const { source } = info;
    const { path } = source;
    const at = (rule: Rule, line: number, fix: string): void => add(rule, source.plugin, source.file, line, `${info.name}: ${fix}`);
    const onClass = (name: string): Decorator | undefined => info.decorators.find((decorator) => decorator.name === name && DECAF.test(decorator.from));
    const all = [...info.decorators, ...info.properties.flatMap(({ decorators }) => decorators)];

    const table = onClass("table");
    if (table && !path.split("/").slice(0, -1).includes("models")) at("table-place", table.line, "move it to a models folder");
    const both = onClass("uimodel") && onClass("uilayout");
    if (both) at("model-or-layout", both.line, "keep @uimodel or @uilayout, one erases the other");
    if (MODEL.some(onClass)) {
      const first = named.get(info.name);
      if (first) at("unique-name", info.line, `rename it, ${first.source.file}:${first.line} has the same name`);
      else named.set(info.name, info);
    }

    if (/^src\/(cli\/)?shared\/(.+\/)?models\//.test(path))
      for (const { name, line } of all.filter(({ name, from }) => LAYOUT_ONLY.includes(name) && DECAF.test(from)))
        at("shared-model", line, `remove @${name}, it belongs to a layout in ui/layout`);
    if (/^src\/(cli\/)?backend\//.test(path) && (/\/models\//.test(path) || onClass("table") || onClass("model")))
      for (const { name, line } of all.filter(({ from }) => SCREEN.test(from)))
        at("backend-model", line, `remove @${name}; a model a screen shows goes in shared/models`);

    if (!UI.test(path)) continue;
    const inside = path.replace(UI, "");
    if (/^(plugin|panels)\.ts$/.test(inside)) {
      const wrong = [...info.decorators.filter(({ name }) => name !== "panel"), ...info.properties.flatMap(({ decorators }) => decorators)];
      for (const { name, line } of wrong) at("panel-class", line, `remove @${name}, only @panel on the class is read here`);
    }
    if (inside.startsWith("components/"))
      for (const { name, line } of all.filter(({ name, from }) => DECAF.test(from) && name !== "Dynamic"))
        at("component-decorator", line, `remove @${name}; a model goes in shared/models or ui/layout`);
    if (inside.startsWith("handlers/"))
      for (const { name, line } of all) at("handler-decorator", line, `remove @${name}; a handler only extends its base class`);

    const drawnOf = ({ decorators }: Property): Decorator[] => decorators.filter(({ name, from }) => DRAWN.includes(name) && SCREEN.test(from));
    /** What a position draws. A class the plugins do not have comes from a library: a component. */
    const kindOf = ({ name, args }: Decorator, owner: ClassInfo): string => {
      if (name !== "uislot") return name === "uichild" ? "model" : "component";
      const local = args[0]?.getText() ?? "";
      const given = find(owner.source.names.get(local)?.name ?? local, owner.source.plugin);
      return reaches(given, "Model") || isLayout(given) ? "model" : "component";
    };
    for (const property of info.properties) {
      const drawn = drawnOf(property);
      const slot = property.decorators.some(({ name, from }) => name === "uislot" && SCREEN.test(from));
      for (const { name, line } of property.decorators) {
        if (name === "uilayoutprop" && (slot || isLayout(info)))
          at("layout-width", line, `${property.name}: the width goes in the options of @uislot: { layout: n }`);
        else if (name !== "uislot" && isLayout(info)) at("layout-position", line, `${property.name}: replace @${name} by @uislot(Component | Model)`);
      }
      if (drawn.length > 1) at("one-per-position", drawn[1]!.line, `${property.name}: keep one of ${drawn.map(({ name }) => `@${name}`).join(", ")}`);
      if (!drawn.length) continue;
      const seen = new Set([info]);
      for (let base = find(info.base, source.plugin); base && !seen.has(base); base = find(base.base, base.source.plugin)) {
        seen.add(base);
        const [above] = base.properties.filter(({ name }) => name === property.name).flatMap(drawnOf);
        if (!above) continue;
        if (kindOf(above, base) !== kindOf(drawn[0]!, info))
          at("one-per-position", drawn[0]!.line, `${property.name}: ${base.name} gives a ${kindOf(above, base)} and this class a ${kindOf(drawn[0]!, info)}, give the same kind`);
        break;
      }
    }
  }
  return problems;
}

/**
 * @description Compares the problems found with the ones still allowed.
 * @param {readonly Problem[]} problems - what {@link checkPlugins} found.
 * @param {Pending} pending - count allowed by plugin and rule.
 * @returns {string[]} one message for each count that differs, with its problems; empty when the table is exact.
 */
export function compare(problems: readonly Problem[], pending: Pending): string[] {
  const messages: string[] = [];
  const plugins = new Set([...Object.keys(pending), ...problems.map(({ plugin }) => plugin)]);
  for (const plugin of [...plugins].sort()) {
    if (pending[plugin] && !Object.keys(pending[plugin]).length) messages.push(`${plugin}: nothing pending, take it out of the table`);
    for (const rule of Object.keys(RULES) as Rule[]) {
      const found = problems.filter((problem) => problem.plugin === plugin && problem.rule === rule);
      const allowed = pending[plugin]?.[rule];
      if (found.length === (allowed ?? 0) && allowed !== 0) continue;
      messages.push(
        found.length > (allowed ?? 0)
          ? [`${plugin}: ${rule} (${RULES[rule]}), ${found.length} found and ${allowed ?? 0} allowed`, ...found.map(({ file, line, fix }) => `  ${file}:${line} ${fix}`)].join("\n")
          : `${plugin}: ${rule} fell from ${allowed} to ${found.length}, ${found.length ? "write the new count in" : "take it out of"} the table`
      );
    }
  }
  return messages;
}
