/**
 * @module harness-files/ui/helpers/editor-languages
 * @description Language grammars of the file editor, from the `languages` extra.
 * @summary Maps a file extension to a language kind with the same table the
 * editor of the reference uses, then loads only the CodeMirror packages of that
 * kind from the extra files served by the files plugin. Bare imports of an extra
 * file resolve to the modules of the application; relative imports resolve to
 * other files of the extra. Every module resolves once. Without the extra only
 * JavaScript and TypeScript are coloured; a grammar that fails to load leaves
 * plain text and writes one log line.
 */
import type { Extension } from "@codemirror/state";
import { Logging } from "@decaf-ts/logging";
import { FilesLanguageError } from "../../shared/errors";
import type { IFilesExtrasTransport } from "../../shared/extras";

/** Language key of a file extension, or `null` for plain text. */
export function languageKeyForExt(ext: string): string | null {
  switch (ext) {
    case "js":
    case "mjs":
    case "cjs":
      return "js";
    case "jsx":
      return "jsx";
    case "ts":
    case "mts":
    case "cts":
      return "ts";
    case "tsx":
      return "tsx";
    case "json":
    case "jsonc":
      return "json";
    case "jsonl":
    case "ndjson":
      return "jsonl";
    case "md":
    case "markdown":
      return "md";
    case "py":
    case "pyw":
      return "python";
    case "html":
    case "htm":
      return "html";
    case "css":
      return "css";
    case "xml":
    case "xsl":
      return "xml";
    case "yaml":
    case "yml":
      return "yaml";
    case "sql":
      return "sql";
    case "java":
      return "java";
    case "cs":
      return "csharp";
    case "kt":
    case "kts":
      return "kotlin";
    case "swift":
      return "swift";
    case "c":
    case "h":
      return "c";
    case "cc":
    case "cpp":
    case "cxx":
    case "hpp":
    case "hh":
    case "hxx":
      return "cpp";
    case "rs":
      return "rust";
    case "go":
      return "go";
    case "php":
      return "php";
    case "sh":
    case "bash":
    case "zsh":
      return "shell";
    case "toml":
      return "toml";
    case "nginx":
    case "conf":
      return "nginx";
    case "dockerfile":
    case "docker":
      return "dockerfile";
    case "properties":
    case "env":
      return "properties";
    case "vue":
      return "vue";
    case "scss":
      return "scss";
    case "sass":
      return "sass";
    case "less":
      return "less";
    case "styl":
      return "stylus";
    case "rb":
      return "ruby";
    case "lua":
      return "lua";
    case "pl":
    case "pm":
      return "perl";
    case "r":
      return "r";
    case "dart":
      return "dart";
    case "scala":
    case "sc":
      return "scala";
    case "groovy":
      return "groovy";
    case "ps1":
    case "psm1":
      return "powershell";
    case "diff":
    case "patch":
      return "diff";
    case "proto":
      return "protobuf";
    case "cmake":
      return "cmake";
    case "pug":
      return "pug";
    case "tcl":
      return "tcl";
    case "hs":
      return "haskell";
    case "clj":
    case "cljs":
      return "clojure";
    case "erl":
      return "erlang";
    case "jl":
      return "julia";
    case "pas":
      return "pascal";
    case "vb":
      return "vb";
    case "vhd":
      return "vhdl";
    case "tex":
      return "stex";
    case "mm":
      return "objectivecpp";
    default:
      return null;
  }
}

/** Language key of a workspace path. */
export function languageKeyForPath(path: string): string | null {
  const name = path.split(/[\\/]/).pop() ?? "";
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  const ext =
    dot > 0
      ? lower.slice(dot + 1)
      : ["dockerfile", "docker", "makefile"].includes(lower)
        ? lower
        : "";
  return ext ? languageKeyForExt(ext) : null;
}

/** Kinds the application itself colours, with no extra installed. */
export const BUILTIN_LANGUAGE_KEYS: readonly string[] = ["js", "jsx", "ts", "tsx"];

/** How one kind is loaded: a language support package or a stream mode. */
export interface ExtraLanguageFactory {
  /** Flat name of the extra file that exports the factory. */
  readonly file: string;
  /** Name of the exported factory or stream parser. */
  readonly exportName: string;
  /** Whether the export is a stream parser wrapped in `StreamLanguage`. */
  readonly stream?: boolean;
}

/** Every kind the `languages` extra can load. */
export const EXTRA_LANGUAGE_FACTORIES: Readonly<Record<string, ExtraLanguageFactory>> = {
  md: { file: "lang-markdown.js", exportName: "markdown" },
  html: { file: "lang-html.js", exportName: "html" },
  css: { file: "lang-css.js", exportName: "css" },
  php: { file: "lang-php.js", exportName: "php" },
  vue: { file: "lang-vue.js", exportName: "vue" },
  json: { file: "legacy-javascript.js", exportName: "json", stream: true },
  jsonl: { file: "legacy-javascript.js", exportName: "json", stream: true },
  python: { file: "legacy-python.js", exportName: "python", stream: true },
  xml: { file: "legacy-xml.js", exportName: "xml", stream: true },
  yaml: { file: "legacy-yaml.js", exportName: "yaml", stream: true },
  sql: { file: "legacy-sql.js", exportName: "standardSQL", stream: true },
  java: { file: "legacy-clike.js", exportName: "java", stream: true },
  csharp: { file: "legacy-clike.js", exportName: "csharp", stream: true },
  kotlin: { file: "legacy-clike.js", exportName: "kotlin", stream: true },
  swift: { file: "legacy-swift.js", exportName: "swift", stream: true },
  c: { file: "legacy-clike.js", exportName: "c", stream: true },
  cpp: { file: "legacy-clike.js", exportName: "cpp", stream: true },
  objectivecpp: { file: "legacy-clike.js", exportName: "objectiveCpp", stream: true },
  rust: { file: "legacy-rust.js", exportName: "rust", stream: true },
  go: { file: "legacy-go.js", exportName: "go", stream: true },
  shell: { file: "legacy-shell.js", exportName: "shell", stream: true },
  toml: { file: "legacy-toml.js", exportName: "toml", stream: true },
  nginx: { file: "legacy-nginx.js", exportName: "nginx", stream: true },
  dockerfile: { file: "legacy-dockerfile.js", exportName: "dockerFile", stream: true },
  properties: { file: "legacy-properties.js", exportName: "properties", stream: true },
  scss: { file: "legacy-css.js", exportName: "sCSS", stream: true },
  sass: { file: "legacy-sass.js", exportName: "sass", stream: true },
  less: { file: "legacy-css.js", exportName: "less", stream: true },
  stylus: { file: "legacy-stylus.js", exportName: "stylus", stream: true },
  ruby: { file: "legacy-ruby.js", exportName: "ruby", stream: true },
  lua: { file: "legacy-lua.js", exportName: "lua", stream: true },
  perl: { file: "legacy-perl.js", exportName: "perl", stream: true },
  r: { file: "legacy-r.js", exportName: "r", stream: true },
  dart: { file: "legacy-clike.js", exportName: "dart", stream: true },
  scala: { file: "legacy-clike.js", exportName: "scala", stream: true },
  groovy: { file: "legacy-groovy.js", exportName: "groovy", stream: true },
  powershell: { file: "legacy-powershell.js", exportName: "powerShell", stream: true },
  diff: { file: "legacy-diff.js", exportName: "diff", stream: true },
  protobuf: { file: "legacy-protobuf.js", exportName: "protobuf", stream: true },
  cmake: { file: "legacy-cmake.js", exportName: "cmake", stream: true },
  pug: { file: "legacy-pug.js", exportName: "pug", stream: true },
  tcl: { file: "legacy-tcl.js", exportName: "tcl", stream: true },
  haskell: { file: "legacy-haskell.js", exportName: "haskell", stream: true },
  clojure: { file: "legacy-clojure.js", exportName: "clojure", stream: true },
  erlang: { file: "legacy-erlang.js", exportName: "erlang", stream: true },
  julia: { file: "legacy-julia.js", exportName: "julia", stream: true },
  pascal: { file: "legacy-pascal.js", exportName: "pascal", stream: true },
  vb: { file: "legacy-vb.js", exportName: "vb", stream: true },
  vhdl: { file: "legacy-vhdl.js", exportName: "vhdl", stream: true },
  stex: { file: "legacy-stex.js", exportName: "stex", stream: true },
};

/** The 48 kinds the `languages` extra adds over JavaScript, TypeScript and JSON. */
export const EXTRA_LANGUAGE_KINDS: readonly string[] = Object.keys(
  EXTRA_LANGUAGE_FACTORIES
).filter((key) => !["json", "jsonl"].includes(key));

/** Package specifiers the application itself provides to an extra file. */
const APP_SPECIFIERS = new Set([
  "@codemirror/autocomplete",
  "@codemirror/commands",
  "@codemirror/lang-javascript",
  "@codemirror/language",
  "@codemirror/search",
  "@codemirror/state",
  "@codemirror/view",
  "@lezer/common",
  "@lezer/highlight",
  "@lezer/lr",
]);

/** Extra flat file names of the `languages` extra, by package name and package path. */
const EXTRA_FILES = new Map<string, string>([
  ["@codemirror/lang-markdown\0dist/index.js", "lang-markdown.js"],
  ["@codemirror/lang-html\0dist/index.js", "lang-html.js"],
  ["@codemirror/lang-css\0dist/index.js", "lang-css.js"],
  ["@codemirror/lang-php\0dist/index.js", "lang-php.js"],
  ["@codemirror/lang-vue\0dist/index.js", "lang-vue.js"],
  ["@lezer/markdown\0dist/index.js", "lezer-markdown.js"],
  ["@lezer/html\0dist/index.js", "lezer-html.js"],
  ["@lezer/css\0dist/index.js", "lezer-css.js"],
  ["@lezer/php\0dist/index.js", "lezer-php.js"],
  ["@codemirror/legacy-modes\0mode/clike.js", "legacy-clike.js"],
  ["@codemirror/legacy-modes\0mode/clojure.js", "legacy-clojure.js"],
  ["@codemirror/legacy-modes\0mode/cmake.js", "legacy-cmake.js"],
  ["@codemirror/legacy-modes\0mode/css.js", "legacy-css.js"],
  ["@codemirror/legacy-modes\0mode/diff.js", "legacy-diff.js"],
  ["@codemirror/legacy-modes\0mode/dockerfile.js", "legacy-dockerfile.js"],
  ["@codemirror/legacy-modes\0mode/erlang.js", "legacy-erlang.js"],
  ["@codemirror/legacy-modes\0mode/go.js", "legacy-go.js"],
  ["@codemirror/legacy-modes\0mode/groovy.js", "legacy-groovy.js"],
  ["@codemirror/legacy-modes\0mode/haskell.js", "legacy-haskell.js"],
  ["@codemirror/legacy-modes\0mode/javascript.js", "legacy-javascript.js"],
  ["@codemirror/legacy-modes\0mode/julia.js", "legacy-julia.js"],
  ["@codemirror/legacy-modes\0mode/lua.js", "legacy-lua.js"],
  ["@codemirror/legacy-modes\0mode/nginx.js", "legacy-nginx.js"],
  ["@codemirror/legacy-modes\0mode/pascal.js", "legacy-pascal.js"],
  ["@codemirror/legacy-modes\0mode/perl.js", "legacy-perl.js"],
  ["@codemirror/legacy-modes\0mode/powershell.js", "legacy-powershell.js"],
  ["@codemirror/legacy-modes\0mode/properties.js", "legacy-properties.js"],
  ["@codemirror/legacy-modes\0mode/protobuf.js", "legacy-protobuf.js"],
  ["@codemirror/legacy-modes\0mode/pug.js", "legacy-pug.js"],
  ["@codemirror/legacy-modes\0mode/python.js", "legacy-python.js"],
  ["@codemirror/legacy-modes\0mode/r.js", "legacy-r.js"],
  ["@codemirror/legacy-modes\0mode/ruby.js", "legacy-ruby.js"],
  ["@codemirror/legacy-modes\0mode/rust.js", "legacy-rust.js"],
  ["@codemirror/legacy-modes\0mode/sass.js", "legacy-sass.js"],
  ["@codemirror/legacy-modes\0mode/shell.js", "legacy-shell.js"],
  ["@codemirror/legacy-modes\0mode/simple-mode.js", "legacy-simple-mode.js"],
  ["@codemirror/legacy-modes\0mode/sql.js", "legacy-sql.js"],
  ["@codemirror/legacy-modes\0mode/stex.js", "legacy-stex.js"],
  ["@codemirror/legacy-modes\0mode/stylus.js", "legacy-stylus.js"],
  ["@codemirror/legacy-modes\0mode/swift.js", "legacy-swift.js"],
  ["@codemirror/legacy-modes\0mode/tcl.js", "legacy-tcl.js"],
  ["@codemirror/legacy-modes\0mode/toml.js", "legacy-toml.js"],
  ["@codemirror/legacy-modes\0mode/vb.js", "legacy-vb.js"],
  ["@codemirror/legacy-modes\0mode/vhdl.js", "legacy-vhdl.js"],
  ["@codemirror/legacy-modes\0mode/xml.js", "legacy-xml.js"],
  ["@codemirror/legacy-modes\0mode/yaml.js", "legacy-yaml.js"],
]);

/** Package path of one flat extra file name. */
const EXTRA_PATHS = new Map<string, { pkg: string; path: string }>(
  [...EXTRA_FILES.entries()].map(([key, name]) => {
    const [pkg, path] = key.split("\0");
    return [name, { pkg: pkg as string, path: path as string }];
  })
);

/** Flat extra file name of an import written inside one extra file. */
export function resolveLanguageSpecifier(
  spec: string,
  fromPkg: string,
  fromPath: string
): { kind: "app"; id: string } | { kind: "extra"; name: string } | null {
  if (spec.startsWith(".")) {
    const parts = fromPath.split("/").slice(0, -1);
    for (const part of spec.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") parts.pop();
      else parts.push(part);
    }
    const path = parts.join("/");
    const name = EXTRA_FILES.get(`${fromPkg}\0${path}`);
    return name ? { kind: "extra", name } : null;
  }
  if (APP_SPECIFIERS.has(spec)) return { kind: "app", id: spec };
  const files = [...EXTRA_FILES.entries()].filter(([key]) => key.startsWith(`${spec}\0`));
  const single = files.length === 1 ? files[0] : undefined;
  return single ? { kind: "extra", name: single[1] } : null;
}

/** Rewrites the import specifiers of an extra module with {@link replace}. */
export function rewriteLanguageImports(
  source: string,
  replace: (spec: string) => string | null
): string {
  const swap = (spec: string): string => replace(spec) ?? spec;
  return source
    .replace(
      /(\b(?:from|import)\s*)(["'])([^"'\n]+)\2/gu,
      (whole, head: string, quote: string, spec: string) =>
        spec.startsWith(".") || !/^[\w@]/.test(spec)
          ? `${head}${quote}${swap(spec)}${quote}`
          : `${head}${quote}${swap(spec)}${quote}`
    )
    .replace(
      /(\bimport\s*\(\s*)(["'])([^"'\n]+)\2(\s*\))/gu,
      (whole, head: string, quote: string, spec: string, tail: string) =>
        `${head}${quote}${swap(spec)}${quote}${tail}`
    );
}

/** How the loader reads, wraps and imports the modules of the extra. */
export interface LanguageModuleIO {
  /** Text of one flat extra file. */
  read(name: string): Promise<string>;
  /** Module namespace of one application package. */
  appModule(spec: string): Promise<Record<string, unknown>>;
  /** URL under which rewritten module code can be imported. */
  makeUrl(source: string): string;
  /** Import one module URL. */
  importUrl(url: string): Promise<Record<string, unknown>>;
  /** Free a URL of {@link makeUrl} whose module was imported. */
  revokeUrl(url: string): void;
}

/** Loads the modules of the `languages` extra, each once. */
export interface LanguageModuleLoader {
  load(name: string): Promise<Record<string, unknown>>;
  /** Application module namespaces, reached through their shim. */
  appNamespace(spec: string): Promise<Record<string, unknown>>;
}

/**
 * @description Create the module loader of the `languages` extra
 * @summary Every extra file reads once and imports once; every application
 * module reached through a shim that re-exports its bindings once. Each URL is
 * revoked once its module is imported: later imports of it are answered by the
 * module map of the page. An import
 * of an extra file that is not listed, or a module that fails to import,
 * rejects, so the caller falls back to plain text.
 * @param {LanguageModuleIO} io - file reader, application modules and URL importer.
 * @returns {LanguageModuleLoader} cached loader.
 */
export function createLanguageModuleLoader(
  io: LanguageModuleIO
): LanguageModuleLoader {
  const appShims = new Map<string, Promise<string>>();
  const files = new Map<string, Promise<Record<string, unknown>>>();
  const extraUrls = new Map<string, string>();
  const key = "__dcfFilesLangModules";
  const globalRegistry = (): Record<string, Record<string, unknown>> => {
    const holder = globalThis as Record<string, unknown>;
    holder[key] ??= {};
    return holder[key] as Record<string, Record<string, unknown>>;
  };
  const importOnce = async (url: string): Promise<Record<string, unknown>> => {
    try {
      return await io.importUrl(url);
    } finally {
      io.revokeUrl(url);
    }
  };
  const appShim = (spec: string): Promise<string> => {
    let shim = appShims.get(spec);
    if (!shim) {
      shim = io.appModule(spec).then(async (namespace) => {
        globalRegistry()[spec] = namespace;
        const names = Object.keys(namespace).filter(
          (name) => name !== "default" && /^[A-Za-z_$][\w$]*$/.test(name)
        );
        const code =
          `const m = globalThis[${JSON.stringify(key)}][${JSON.stringify(spec)}];\n` +
          names.map((name) => `export const ${name} = m[${JSON.stringify(name)}];`).join("\n") +
          `\nexport default m.default ?? m;`;
        const url = io.makeUrl(code);
        await importOnce(url);
        return url;
      });
      appShims.set(spec, shim);
      shim.catch(() => appShims.delete(spec));
    }
    return shim;
  };
  const load = (name: string): Promise<Record<string, unknown>> => {
    let entry = files.get(name);
    if (!entry) {
      entry = (async () => {
        const location = EXTRA_PATHS.get(name);
        if (!location) throw new FilesLanguageError(`Unknown extra file ${name}`);
        const source = await io.read(name);
        const targets = new Map<string, Promise<string | null>>();
        const targetOf = (spec: string): Promise<string | null> => {
          let target = targets.get(spec);
          if (!target) {
            const resolved = resolveLanguageSpecifier(spec, location.pkg, location.path);
            target =
              resolved?.kind === "app"
                ? appShim(resolved.id)
                : resolved?.kind === "extra"
                  ? load(resolved.name).then(() => extraUrls.get(resolved.name) ?? null)
                  : Promise.resolve(null);
            targets.set(spec, target);
          }
          return target;
        };
        const urls = new Map<string, string>();
        const needs = [...source.matchAll(/(?:\bfrom|\bimport)\s*["']([^"']+)["']/gu)].map(
          (match) => match[1] as string
        );
        await Promise.all(
          [...new Set(needs)].map(async (spec) => {
            const target = await targetOf(spec);
            if (target) urls.set(spec, target);
          })
        );
        const rewritten = rewriteLanguageImports(source, (spec) => urls.get(spec) ?? null);
        const url = io.makeUrl(rewritten);
        extraUrls.set(name, url);
        return importOnce(url);
      })();
      files.set(name, entry);
      entry.catch(() => files.delete(name));
    }
    return entry;
  };
  return {
    load,
    appNamespace: (spec) => {
      const namespace = globalRegistry()[spec];
      return namespace
        ? Promise.resolve(namespace)
        : appShim(spec).then(() => globalRegistry()[spec] as Record<string, unknown>);
    },
  };
}

/** Default application module imports. */
async function importAppModule(spec: string): Promise<Record<string, unknown>> {
  switch (spec) {
    case "@codemirror/autocomplete":
      return import("@codemirror/autocomplete");
    case "@codemirror/commands":
      return import("@codemirror/commands");
    case "@codemirror/lang-javascript":
      return import("@codemirror/lang-javascript");
    case "@codemirror/language":
      return import("@codemirror/language");
    case "@codemirror/search":
      return import("@codemirror/search");
    case "@codemirror/state":
      return import("@codemirror/state");
    case "@codemirror/view":
      return import("@codemirror/view");
    case "@lezer/common":
      return import("@lezer/common");
    case "@lezer/highlight":
      return import("@lezer/highlight");
    case "@lezer/lr":
      return import("@lezer/lr");
    default:
      throw new FilesLanguageError(`Unknown application module ${spec}`);
  }
}

/** Loader that reads the extra files through the files plugin transport. */
export function createTransportLanguageIO(
  transport: IFilesExtrasTransport
): LanguageModuleIO {
  return {
    read: (name) => transport.file("languages", name).then((blob) => blob.text()),
    appModule: (spec) => importAppModule(spec),
    makeUrl: (source) =>
      URL.createObjectURL(new Blob([source], { type: "text/javascript" })),
    importUrl: (url) => import(/* @vite-ignore */ url),
    revokeUrl: (url) => URL.revokeObjectURL(url),
  };
}

/** One loader for each transport of the page, so that every module loads once. */
const LOADERS = new WeakMap<IFilesExtrasTransport, LanguageModuleLoader>();

/** Builds the CodeMirror extension of one language kind from the extra. */
async function buildExtraExtension(
  key: string,
  loader: LanguageModuleLoader
): Promise<Extension[]> {
  const factory = EXTRA_LANGUAGE_FACTORIES[key];
  if (!factory) return [];
  const module = await loader.load(factory.file);
  const exported = module[factory.exportName];
  if (exported === undefined) throw new FilesLanguageError(`Missing export ${factory.exportName}`);
  if (!factory.stream) {
    if (typeof exported !== "function") {
      throw new FilesLanguageError(`Export ${factory.exportName} is not a language factory`);
    }
    return [(exported as () => Extension)()];
  }
  const language = await loader.appNamespace("@codemirror/language");
  const StreamLanguage = (language as { StreamLanguage?: { define(parser: unknown): Extension } })
    .StreamLanguage;
  if (!StreamLanguage) throw new FilesLanguageError("StreamLanguage is missing");
  return [StreamLanguage.define(exported)];
}

/** CodeMirror language extension of JavaScript or TypeScript; `null` for another kind. */
export async function builtinLanguageExtensions(path: string): Promise<Extension[] | null> {
  const key = languageKeyForPath(path);
  if (!key || !BUILTIN_LANGUAGE_KEYS.includes(key)) return null;
  const js = await import("@codemirror/lang-javascript");
  const typescript = key === "ts" || key === "tsx";
  const jsx = key === "jsx" || key === "tsx" || key === "js";
  return [js.javascript({ typescript, jsx })];
}

/**
 * @description Resolve the language extension of one file
 * @summary JavaScript and TypeScript always resolve. Every other kind asks
 * the server whether `languages` is installed, then loads its grammar from the
 * extra; absence, a failed module or a failed import leaves plain text and one
 * log line.
 * @param {string} path - workspace-relative file path.
 * @param {IFilesExtrasTransport | null} transport - extras transport, absent in a host without one.
 * @param {Partial<LanguageModuleIO>} [io] - overrides for tests.
 * @returns {Promise<Extension[]>} CodeMirror extensions, empty for plain text.
 */
export async function languageExtensionsFor(
  path: string,
  transport: IFilesExtrasTransport | null,
  io?: Partial<LanguageModuleIO>
): Promise<Extension[]> {
  const builtin = await builtinLanguageExtensions(path);
  if (builtin) return builtin;
  const key = languageKeyForPath(path);
  if (!key || !transport) return [];
  try {
    const list = await transport.list();
    if (!list.some((extra) => extra.id === "languages" && extra.state === "installed")) {
      return [];
    }
    let loader = LOADERS.get(transport);
    if (!loader) {
      loader = createLanguageModuleLoader({ ...createTransportLanguageIO(transport), ...io });
      LOADERS.set(transport, loader);
    }
    return await buildExtraExtension(key, loader);
  } catch (error: unknown) {
    // One log line per failed grammar (AC 246); the editor keeps plain text.
    Logging.for("harness-files").warn(
      `language "${key}" not loaded: ${error instanceof Error ? error.message : String(error)}`
    );
    return [];
  }
}
