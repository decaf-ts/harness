/**
 * @module harness/tests/unit/structure/plugin-list.test
 * @summary The plugins of the application come from a generated list (`bin/plugin-list.mjs`): it holds every
 * plugin with `src/ui/plugin.ts`, and no other file of the application names one of them, the providers
 * contract apart.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");
const SCRIPT = join(ROOT, "bin/plugin-list.mjs");
const APP = "src/frontend/src/app";
const LIST = `${APP}/plugins/plugins.generated.ts`;

/** What the chat, the preferences and two sections ask providers from outside the injector of the plugin. */
const PROVIDERS_CONTRACT =
  /^import \{ (provideHarnessProviders|ProvidersClient, providersApiOf) \} from ["']@decaf-ts\/harness-providers\/ui\/shell["'];$/gm;

const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const packages = readdirSync(join(ROOT, "plugins"))
  .filter((folder) => existsSync(join(ROOT, "plugins", folder, "src/ui/plugin.ts")))
  .map((folder) => JSON.parse(read(`plugins/${folder}/package.json`)).name as string);

describe("the list of plugins of the application", () => {
  it("holds the plugins that have src/ui/plugin.ts", () => {
    expect(packages).toEqual(["@decaf-ts/harness-providers", "@decaf-ts/harness-terminal"]);
    const imported = [...read(LIST).matchAll(/^import \{ \w+ \} from "(.+)\/ui\/shell";$/gm)].map(([, name]) => name);
    expect(imported).toEqual(packages);
  });

  it("is the only file of the application that names them", () => {
    const files = readdirSync(join(ROOT, APP), { recursive: true, encoding: "utf8" })
      .map((file) => `${APP}/${file}`)
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts") && file !== LIST);
    const imports = packages.map((name) => new RegExp(`["']${name}(/[^"']*)?["']`));
    expect(files.filter((file) => imports.some((name) => name.test(read(file).replace(PROVIDERS_CONTRACT, ""))))).toEqual([]);
    expect(read(`${APP}/app.config.ts`)).toContain("provideHarnessPlugins(HARNESS_PLUGINS)");
  });

  it("is written before the start, the builds and the front-end tests", () => {
    const { scripts } = JSON.parse(read("package.json"));
    for (const script of ["prebuild", "prebuild:prod", "start:web"]) expect(scripts[script]).toContain("npm run plugin-list");
    for (const runner of ["bin/ng-serve.mjs", "bin/vite-runner.mjs"]) expect(read(runner)).toMatch(/^\s*writePluginList\(/m);
  });

  it("gets a plugin added to the folder, in the order of the folders, and refuses one without its class", () => {
    const root = mkdtempSync(join(tmpdir(), "plugin-list-"));
    const add = (folder: string, code: string) => {
      mkdirSync(join(root, "plugins", folder, "src/ui"), { recursive: true });
      writeFileSync(join(root, "plugins", folder, "package.json"), JSON.stringify({ name: `@x/${folder}` }));
      writeFileSync(join(root, "plugins", folder, "src/ui/plugin.ts"), code);
    };
    mkdirSync(join(root, APP, "plugins"), { recursive: true });
    mkdirSync(join(root, "plugins/server-only"), { recursive: true });
    add("b", "export class BPlugin extends HarnessPlugin {}\n");
    add("a", "export class APlugin extends HarnessPlugin {}\n");
    execFileSync(process.execPath, [SCRIPT], { cwd: root });
    const list = readFileSync(join(root, LIST), "utf8");
    expect(list).toContain('import { APlugin } from "@x/a/ui/shell";\nimport { BPlugin } from "@x/b/ui/shell";\n');
    expect(list).toContain("[new APlugin(), new BPlugin()]");
    add("c", "export const nothing = 1;\n");
    expect(spawnSync(process.execPath, [SCRIPT], { cwd: root }).status).toBe(1);
    expect(readFileSync(join(root, LIST), "utf8")).toBe(list);
  });
});
