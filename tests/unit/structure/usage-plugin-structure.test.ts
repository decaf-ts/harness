/**
 * @module harness/tests/unit/structure/usage-plugin-structure.test
 * @summary The usage plugin (spec `usage-accounts`, story S0): its name, its folders and the pattern of its components.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import * as ts from "typescript";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const PLUGIN = join(ROOT, "plugins/usage");
const SRC = join(PLUGIN, "src");
const COMPONENTS = join(SRC, "ui/components");

const read = (file: string): string => readFileSync(file, "utf8");
const json = (file: string): Record<string, any> => JSON.parse(read(file));
const files = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(SRC, join(entry.parentPath, entry.name)));
const names = readdirSync(COMPONENTS);
/** A story and its spec keep the name they came with (`stories.test.ts`). */
const isStory = (file: string): boolean => /\.stories(\.spec)?\.ts$/.test(file);

describe("usage plugin structure", () => {
  it("C33 names only the usage plugin", () => {
    const { name, decaf } = json(join(PLUGIN, "package.json"));
    expect([name, decaf.plugin.id]).toEqual(["@decaf-ts/harness-usage", "usage"]);
    // Written in two parts, so that this file does not name it either.
    const old = `@decaf-ts/harness-${"cost"}|plugins/${"cost"}`;
    const search = spawnSync(
      "git",
      [
        "grep",
        "--untracked",
        "-lE",
        old,
        "--",
        ".",
        ":(exclude)workdocs/ai",
        ":(exclude)graphify-out",
        // C37 starts the server with the old name in the configuration.
        ":(exclude)tests/integration/server/usage-accounts.plugin.test.ts",
      ],
      { cwd: ROOT, encoding: "utf8" }
    );
    expect(search.stdout).toBe("");
    // `git grep` exits 1 when it ran and found nothing; any other status is a failed search.
    expect(search.status).toBe(1);
  });

  it("C34 has the folders of a plugin", () => {
    expect(readdirSync(SRC).sort()).toEqual(["backend", "index.ts", "shared", "ui"]);
    const { exports: entries } = json(join(PLUGIN, "package.json"));
    expect(Object.keys(entries)).toEqual(expect.arrayContaining([".", "./shared", "./backend", "./ui"]));
    const imports = files(join(SRC, "ui"))
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
      .flatMap((file) =>
        ts
          .preProcessFile(read(join(SRC, file)), true, true)
          .importedFiles.map(({ fileName }) => ({
            file,
            target: fileName.startsWith(".") ? relative(SRC, resolve(SRC, dirname(file), fileName)) : fileName,
          }))
      );
    expect(imports.length).toBeGreaterThan(20);
    expect(imports.filter(({ target }) => /^backend(\/|$)|\/backend(\/|$)/.test(target))).toEqual([]);
  });

  it("C35 owns its two screens", () => {
    expect(existsSync(join(ROOT, "src/ui/harness/usage"))).toBe(false);
    expect(names).toEqual(expect.arrayContaining(["attribution", "summary"]));
    for (const name of ["attribution", "summary"]) expect(existsSync(join(COMPONENTS, name, "theme.ts"))).toBe(true);
    const keys = (node: Record<string, any>, path = ""): string[] =>
      Object.entries(node).flatMap(([key, value]) =>
        typeof value === "string" ? [`${path}${key}`] : keys(value, `${path}${key}.`)
      );
    const [en, pt] = ["en", "pt"].map((lang) => keys(json(join(SRC, `ui/i18n/${lang}.json`))));
    expect(pt).toEqual(en);
    // Every text a template or a class names is one of the plugin.
    const used = files(join(SRC, "ui"))
      .filter((file) => /\.(html|ts)$/.test(file) && !file.endsWith(".spec.ts"))
      .flatMap((file) => read(join(SRC, file)).match(/harness\.ai\.usage\.\w+(\.\w+)?/g) ?? []);
    expect(used.filter((key) => !en.some((known) => known === key || known.startsWith(`${key}.`)))).toEqual([]);
  });

  it("C47 the components follow the names of the repository", () => {
    expect(names.sort()).toEqual(["account", "attribution", "screens", "summary"]);
    const entry = read(join(SRC, "ui/public-api.ts"));
    for (const name of names) {
      expect(readdirSync(join(COMPONENTS, name)).filter((file) => !isStory(file)).sort()).toEqual(
        [
          "README.md",
          `${name}.component.html`,
          `${name}.component.scss`,
          `${name}.component.spec.ts`,
          `${name}.component.ts`,
          "theme.ts",
        ].sort()
      );
      const type = `DcfHarnessUsage${name[0].toUpperCase()}${name.slice(1)}Component`;
      const source = read(join(COMPONENTS, name, `${name}.component.ts`));
      expect(source).toContain(`export class ${type} `);
      expect(source).toContain(`selector: "ngx-decaf-harness-usage-${name}"`);
      expect(entry).toContain(`export { ${type} } from "./components/${name}/${name}.component";`);
    }
    expect(files(join(SRC, "ui")).filter((file) => !isStory(file) && /harness|usage|page/i.test(file.slice(3)))).toEqual([]);
  });

  it("C48 uses the library and the tokens", () => {
    const sources = names.flatMap((name) =>
      [`${name}.component.html`, `${name}.component.ts`, "theme.ts"].map((file) => join(COMPONENTS, name, file))
    );
    const found = sources.flatMap((file) => {
      const text = read(file).replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
      const rules: Record<string, RegExp> = {
        colour: /#[0-9a-f]{3,8}\b(?!\s+let-)|\brgba?\(/i,
        style: /\sstyle=|\[style[.\]]|\bstyles:/,
        prefix: /\bdsw-/,
        element: /<(h[1-6]|button|article|svg)\b/,
        bem: /class(Name)?="[^"]*(__|--)[^"]*"/,
      };
      return Object.entries(rules)
        .filter(([, rule]) => rule.test(text))
        .map(([rule]) => `${relative(SRC, file)}: ${rule}`);
    });
    expect(found).toEqual([]);

    // A class written in a template is one of the few of Tailwind with no slot; a slot holds utilities only.
    const written = sources
      .filter((file) => file.endsWith(".html"))
      .flatMap((file) => [...read(file).matchAll(/\sclass="([^"]*)"/g)].flatMap(([, value]) => value.split(" ")));
    expect([...new Set(written)]).toEqual(["sr-only"]);
    const semantic = sources
      .filter((file) => file.endsWith("theme.ts"))
      .flatMap((file) => read(file).match(/\b(dcf-(?!harness-(fg|color|interactive))[\w-]+|[a-z]+__[a-z-]+|is-[a-z]+)\b/g) ?? []);
    expect(semantic).toEqual([]);
  });
});
