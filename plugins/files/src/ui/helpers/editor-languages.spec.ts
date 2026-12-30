/**
 * @module harness-files/ui/helpers/editor-languages.spec
 * @description Coverage of the language grammars loaded from the languages extra (C73).
 */
import { Logging } from "@decaf-ts/logging";
import { describe, expect, it, vi } from "vitest";
import { FilesLanguageError } from "../../shared/errors";
import type { FilesExtraSummary, IFilesExtrasTransport } from "../../shared/extras";
import {
  EXTRA_LANGUAGE_KINDS,
  createLanguageModuleLoader,
  languageExtensionsFor,
  languageKeyForExt,
  rewriteLanguageImports,
} from "./editor-languages";

/** Extension -> language kind table (the kinds of the reference editor). */
const KINDS: ReadonlyArray<[string, string]> = [
  ["js", "js"], ["mjs", "js"], ["cjs", "js"], ["jsx", "jsx"], ["ts", "ts"],
  ["mts", "ts"], ["cts", "ts"], ["tsx", "tsx"], ["json", "json"], ["jsonc", "json"],
  ["jsonl", "jsonl"], ["ndjson", "jsonl"], ["md", "md"], ["markdown", "md"],
  ["py", "python"], ["pyw", "python"], ["html", "html"], ["htm", "html"], ["css", "css"],
  ["xml", "xml"], ["xsl", "xml"], ["yaml", "yaml"], ["yml", "yaml"], ["sql", "sql"],
  ["java", "java"], ["cs", "csharp"], ["kt", "kotlin"], ["kts", "kotlin"],
  ["swift", "swift"], ["c", "c"], ["h", "c"], ["cc", "cpp"], ["cpp", "cpp"],
  ["cxx", "cpp"], ["hpp", "cpp"], ["hh", "cpp"], ["hxx", "cpp"], ["rs", "rust"],
  ["go", "go"], ["php", "php"], ["sh", "shell"], ["bash", "shell"], ["zsh", "shell"],
  ["toml", "toml"], ["nginx", "nginx"], ["conf", "nginx"], ["dockerfile", "dockerfile"],
  ["docker", "dockerfile"], ["properties", "properties"], ["env", "properties"],
  ["vue", "vue"], ["scss", "scss"], ["sass", "sass"], ["less", "less"], ["styl", "stylus"],
  ["rb", "ruby"], ["lua", "lua"], ["pl", "perl"], ["pm", "perl"], ["r", "r"],
  ["dart", "dart"], ["scala", "scala"], ["sc", "scala"], ["groovy", "groovy"],
  ["ps1", "powershell"], ["psm1", "powershell"], ["diff", "diff"], ["patch", "diff"],
  ["proto", "protobuf"], ["cmake", "cmake"], ["pug", "pug"], ["tcl", "tcl"],
  ["hs", "haskell"], ["clj", "clojure"], ["cljs", "clojure"], ["erl", "erlang"],
  ["jl", "julia"], ["pas", "pascal"], ["vb", "vb"], ["vhd", "vhdl"], ["tex", "stex"],
  ["mm", "objectivecpp"],
];

const EXTRA_KINDS = [
  "c", "clojure", "cmake", "cpp", "csharp", "css", "dart", "diff", "dockerfile",
  "erlang", "go", "groovy", "haskell", "html", "java", "julia", "kotlin",
  "less", "lua", "md", "nginx", "objectivecpp", "pascal", "perl", "php", "powershell",
  "properties", "protobuf", "pug", "python", "r", "ruby", "rust", "sass", "scala",
  "scss", "shell", "sql", "stex", "stylus", "swift", "tcl", "toml", "vb",
  "vhdl", "vue", "xml", "yaml",
];

function transport(installed: boolean): IFilesExtrasTransport {
  const summary: FilesExtraSummary = {
    id: "languages",
    version: "1",
    state: installed ? "installed" : "absent",
    bytes: 1,
    host: "registry.npmjs.org",
    licence: "MIT",
    files: [],
  };
  return {
    list: vi.fn(async () => [summary]),
    events: vi.fn(async () => undefined),
    install: vi.fn(),
    cancel: vi.fn(),
    remove: vi.fn(),
    file: vi.fn(async (_id: string, name: string) => new Blob([`export const ${name} = 1;`])),
  } as unknown as IFilesExtrasTransport;
}

function fakeIO() {
  const urls = new Map<string, string>();
  const reads: string[] = [];
  const imports: string[] = [];
  const sources: Record<string, string> = {
    "legacy-dockerfile.js":
      "// marker dockerfile\nimport { StreamLanguage } from '@codemirror/language';\nimport { simpleMode } from './simple-mode.js';\nexport const dockerFile = 'DOCKER';",
    "legacy-simple-mode.js":
      "// marker simple\nimport { StreamLanguage } from '@codemirror/language';\nexport function simpleMode() { return {}; }",
    "lang-html.js":
      "// marker html\nimport { css } from '@codemirror/lang-css';\nimport { javascript } from '@codemirror/lang-javascript';\nimport { htmlLanguage } from '@lezer/html';\nexport const html = 'HTML';",
    "lang-css.js": "// marker css\nexport const css = () => 'CSS';",
    "lezer-html.js": "// marker lezer-html\nexport const htmlLanguage = 'LHTML';",
    "lang-markdown.js": "// marker md\nimport { html } from '@codemirror/lang-html';\nexport const markdown = () => 'MD';",
    "legacy-python.js": "// marker bad\nthis is not a module\n",
  };
  let seq = 0;
  const io = {
    read: vi.fn(async (name: string) => {
      reads.push(name);
      return sources[name] ?? `export const x = 1;`;
    }),
    appModule: vi.fn(async (spec: string) => ({
      StreamLanguage: { define: (parser: unknown) => ({ kind: "stream", parser }) },
      javascript: () => ({ kind: "js" }),
      [`export_${spec}`]: true,
    })),
    revokeUrl: vi.fn(),
    makeUrl: vi.fn((source: string) => {
      const url = `mem://${++seq}`;
      urls.set(url, source);
      return url;
    }),
    importUrl: vi.fn(async (url: string) => {
      imports.push(url);
      const code = urls.get(url) ?? "";
      if (code.includes("this is not a module")) throw new Error("syntax error");
      const exported: Record<string, unknown> = {};
      for (const match of code.matchAll(/export (?:const|function) (\w+)/gu)) {
        exported[match[1] as string] = () => "EXTENSION";
      }
      return exported;
    }),
  };
  return { io, urls, reads, imports };
}

describe("editor languages", () => {
  it("C73 languages load from the extra into the same editor", async () => {
    for (const [ext, key] of KINDS) {
      expect(languageKeyForExt(ext), ext).toBe(key);
    }
    expect(EXTRA_LANGUAGE_KINDS).toHaveLength(48);
    expect([...EXTRA_LANGUAGE_KINDS].sort()).toEqual(EXTRA_KINDS);

    const js = await languageExtensionsFor("a.ts", transport(false));
    expect(js).toHaveLength(1);
    const plain = await languageExtensionsFor("a.md", transport(false));
    expect(plain).toEqual([]);

    const { io, urls, reads, imports } = fakeIO();
    const loader = createLanguageModuleLoader(io);
    await loader.load("legacy-dockerfile.js");
    await loader.load("legacy-dockerfile.js");
    expect(reads.filter((name) => name === "legacy-dockerfile.js")).toHaveLength(1);
    expect(reads.filter((name) => name === "legacy-simple-mode.js")).toHaveLength(1);
    const codeOf = (marker: string): string =>
      [...urls.values()].find((code) => code.includes(marker)) as string;
    const relativeUrl = [...urls.entries()].find(([, code]) => code.includes("// marker simple"))![0];
    expect(codeOf("// marker dockerfile")).toContain(relativeUrl);
    const appShim = [...urls.entries()].find(([, code]) => code.includes("@codemirror/language"))![0];
    expect(codeOf("// marker dockerfile")).toContain(appShim);
    expect(io.appModule.mock.calls.filter(([spec]) => spec === "@codemirror/language")).toHaveLength(1);
    await loader.load("lang-markdown.js");
    const htmlUrl = [...urls.entries()].find(([, code]) => code.includes("// marker html"))![0];
    const mdCode = codeOf("// marker md");
    expect(mdCode).toContain(htmlUrl);
    expect(io.appModule.mock.calls.filter(([spec]) => spec === "@codemirror/language")).toHaveLength(1);
    const md = await languageExtensionsFor("a.md", transport(true), fakeIO().io);
    expect(md).toEqual(["EXTENSION"]);
    expect(imports.length).toBeGreaterThanOrEqual(4);

    expect(
      rewriteLanguageImports("import { a } from '@codemirror/language';", () => "U1")
    ).toContain("'U1'");

    await expect(loader.load("nope.js")).rejects.toBeInstanceOf(FilesLanguageError);

    const warn = vi.fn();
    const log = vi.spyOn(Logging, "for").mockReturnValue({ warn } as never);
    const broken = await languageExtensionsFor("a.py", transport(true), {
      ...fakeIO().io,
      appModule: async () => ({ StreamLanguage: { define: () => ({}) } }),
    });
    expect(broken).toEqual([]);
    expect(warn).toHaveBeenCalled();
    log.mockRestore();
  });

  it("keeps one loader for the page, imports each module once and revokes every address", async () => {
    const { io, urls } = fakeIO();
    const files = transport(true);
    await languageExtensionsFor("a.md", files, io);
    const reads = io.read.mock.calls.length;
    const made = urls.size;
    await languageExtensionsFor("b.md", files, io);
    expect(io.read.mock.calls).toHaveLength(reads);
    expect(urls.size).toBe(made);
    expect(io.importUrl.mock.calls).toHaveLength(made);
    expect(io.revokeUrl.mock.calls.map(([url]) => url).sort()).toEqual([...urls.keys()].sort());
  });

  it("asks again for an application module that failed once", async () => {
    const { io } = fakeIO();
    io.appModule.mockRejectedValueOnce(new Error("chunk not loaded"));
    const files = transport(true);
    const log = vi.spyOn(Logging, "for").mockReturnValue({ warn: vi.fn() } as never);
    expect(await languageExtensionsFor("a.md", files, io)).toEqual([]);
    expect(await languageExtensionsFor("a.md", files, io)).toEqual(["EXTENSION"]);
    log.mockRestore();
  });
});
