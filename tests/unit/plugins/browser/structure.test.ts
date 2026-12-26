import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, posix } from "node:path";
import ts from "typescript";
import { describe, it, expect } from "vitest";

/** Source files by path relative to `plugins/browser/src`. */
type Sources = Record<string, string>;

const ROOT = join(__dirname, "../../../../plugins/browser/src");

/** First-level entries of the plan section "Plugin structure"; a trailing slash marks a folder. */
const TREE: Record<string, readonly string[]> = {
  "": ["index.ts", "shared/", "backend/", "ui/"],
  "shared/": [
    "index.ts",
    "constants.ts",
    "errors.ts",
    "permissions.ts",
    "protocol.ts",
    "settings.ts",
    "url-policy.ts",
    "view-source.ts",
    "models/",
  ],
  "shared/models/": ["BrowserSettings.ts"],
  "backend/": [
    "index.ts",
    "bundle.ts",
    "config.ts",
    "context.ts",
    "platform.ts",
    "models/",
    "http/",
    "services/",
    "live/",
    "install/",
    "browser/",
    "cdp/",
    "dom/",
    "screencast/",
    "tools/",
    "memory/",
  ],
  "backend/http/": ["BrowserController.ts", "BrowserSettingsController.ts"],
  "backend/services/": [
    "BrowserSettingsService.ts",
    "ChromeResolverService.ts",
    "BrowserInstallService.ts",
    "BrowserRuntimeService.ts",
    "BrowserViewRegistryService.ts",
    "BrowserRecallService.ts",
    "BrowserTabService.ts",
  ],
  "backend/models/": ["BrowserTabRecord.ts"],
  "backend/live/": ["BrowserInstallStream.ts", "BrowserViewStream.ts"],
  "backend/install/": ["installer.ts", "playwright-installer.ts", "privilege-runner.ts"],
  "ui/": [
    "public-api.ts",
    "components/",
    "transport/",
    "helpers/",
    "i18n/",
    "plugin.ts",
    "plugin.spec.ts",
    "panels.ts",
    "shell.ts",
    "dev-fake-feed.ts",
  ],
  "ui/i18n/": ["en.json", "pt.json"],
  "ui/transport/": [
    "feed.ts",
    "install-feed.ts",
    "install.stream.ts",
    "pick-chat.ts",
    "settings-client.ts",
    "view.stream.ts",
  ],
};

/** Packages each layer may import; relative imports are checked against `layers`. */
const IMPORTS: Record<string, { layers: string[]; allows: (name: string, spec: boolean) => boolean }> = {
  shared: {
    layers: ["shared"],
    allows: (name) => !isNode(name) && !/^(@nestjs\/|@angular\/|playwright-core)/.test(name),
  },
  backend: {
    layers: ["backend", "shared"],
    allows: (name) => isNode(name) || /^(@nestjs\/|@decaf-ts\/|playwright-core$|reflect-metadata$)/.test(name),
  },
  ui: {
    layers: ["ui", "shared"],
    allows: (name, spec) =>
      // reflect-metadata is the decorator runtime of the existing settings model.
      /^(@angular\/|@ngx-translate\/core$|rxjs(\/|$)|@harness\/|reflect-metadata$)/.test(name) ||
      // The core plugin is shared; a spec also turns on the owner of the slots.
      /^@decaf-ts\/harness-core\/(ui(\/.+)?|shared)$/.test(name) ||
      // The side panel is shared too: its components, light entry and shared contracts.
      /^@decaf-ts\/harness-side-panel\/(ui(\/.+)?|shared)$/.test(name) ||
      (spec && name === "@decaf-ts/harness-workspaces/ui/shell") ||
      (/^@decaf-ts\//.test(name) && !/^@decaf-ts\/harness-/.test(name)) ||
      (spec && name === "vitest"),
  },
};

function isNode(name: string): boolean {
  return name.startsWith("node:") || builtinModules.includes(name);
}

function pascal(name: string): string {
  return name.replace(/(^|-)([a-z])/g, (_match, _dash, letter: string) => letter.toUpperCase());
}

function readSources(directory: string, prefix = ""): Sources {
  return Object.assign(
    {},
    ...readdirSync(directory, { withFileTypes: true }).map((entry) =>
      entry.isDirectory()
        ? readSources(join(directory, entry.name), `${prefix}${entry.name}/`)
        : { [`${prefix}${entry.name}`]: readFileSync(join(directory, entry.name), "utf8") }
    )
  );
}

/** Paths that do not match the tree, with the reason. */
function treeProblems(sources: Sources): string[] {
  const problems = new Set<string>();
  const components = new Map<string, string[]>();
  for (const path of Object.keys(sources)) {
    const component = /^ui\/components\/([^/]+)\/(.+)$/.exec(path);
    if (component !== null) {
      components.set(component[1]!, [...(components.get(component[1]!) ?? []), component[2]!]);
      continue;
    }
    const parts = path.split("/");
    parts.forEach((part, index) => {
      const folder = parts.slice(0, index).map((name) => `${name}/`).join("");
      const entry = index < parts.length - 1 ? `${part}/` : part;
      if (TREE[folder] !== undefined && !TREE[folder].includes(entry)) problems.add(`${path}: not in the tree`);
    });
  }
  for (const [name, files] of components) {
    const folder = `ui/components/${name}`;
    const expected = ["ts", "html", "scss", "spec.ts"].map((end) => `${name}.component.${end}`);
    expected.push("theme.ts", "README.md");
    for (const file of expected.filter((entry) => !files.includes(entry))) problems.add(`${folder}: misses ${file}`);
    for (const file of files.filter((entry) => !expected.includes(entry))) problems.add(`${folder}/${file}: not in the tree`);
    if (/harness|browser/.test(name)) problems.add(`${folder}: repeats the plugin name`);
    // The panel keeps the class name it had before the short folder names.
    const className = name === "panel" ? "BrowserPanelComponent" : `DcfHarnessBrowser${pascal(name)}Component`;
    if (!new RegExp(`export class ${className}\\b`).test(sources[`${folder}/${name}.component.ts`] ?? "")) {
      problems.add(`${folder}: misses the class ${className}`);
    }
    if (!(sources["ui/public-api.ts"] ?? "").includes(className)) problems.add(`ui/public-api.ts: does not export ${className}`);
  }
  return [...problems];
}

/** Listed entries that do not exist. */
function missingEntries(sources: Sources): string[] {
  const paths = Object.keys(sources);
  return Object.entries(TREE).flatMap(([folder, entries]) =>
    entries.map((entry) => `${folder}${entry}`).filter((entry) => !paths.some((path) => path === entry || (entry.endsWith("/") && path.startsWith(entry))))
  );
}

/** Imports that cross the import table, as `file -> specifier`. */
function importProblems(sources: Sources): string[] {
  return Object.entries(sources).flatMap(([path, text]) => {
    const rule = IMPORTS[path.split("/")[0]!];
    if (rule === undefined || !path.endsWith(".ts")) return [];
    return ts
      .preProcessFile(text, true, true)
      .importedFiles.map((entry) => entry.fileName)
      .filter((name) => {
        if (!name.startsWith(".")) return !rule.allows(name, path.endsWith(".spec.ts"));
        return !rule.layers.includes(posix.join(posix.dirname(path), name).split("/")[0]!);
      })
      .map((name) => `${path} -> ${name}`);
  });
}

describe("browser plugin structure", () => {
  const sources = readSources(ROOT);

  it("[C67] keeps the agreed tree and reports what does not match it", () => {
    expect(treeProblems(sources)).toEqual([]);
    expect(missingEntries(sources)).toEqual([]);

    const name = "sample";
    const folder = `ui/components/${name}`;
    const synthetic: Sources = {
      "ui/foo.component.ts": "",
      "shared/platform.ts": "",
      "ui/public-api.ts": "export { DcfHarnessBrowserSampleComponent } from './x';",
      [`${folder}/${name}.component.ts`]: "export class DcfHarnessBrowserSampleComponent {}",
      [`${folder}/${name}.component.html`]: "",
      [`${folder}/${name}.component.scss`]: "",
      [`${folder}/${name}.component.spec.ts`]: "",
      [`${folder}/theme.ts`]: "",
    };
    expect(treeProblems(synthetic)).toEqual([
      "ui/foo.component.ts: not in the tree",
      "shared/platform.ts: not in the tree",
      `${folder}: misses README.md`,
    ]);
    expect(missingEntries({ "index.ts": "" })).toContain("backend/platform.ts");
  });

  it("[C68] keeps every import inside its layer and reports the ones that cross", () => {
    expect(importProblems(sources)).toEqual([]);

    expect(
      importProblems({
        "shared/x.ts": 'import { join } from "node:path";',
        "ui/x.ts": 'export * from "../backend/index.js";',
        "backend/x.ts": 'import type { Type } from "@angular/core";',
        "ui/helpers/y.ts": 'const load = () => import("playwright-core");',
        "ui/core.ts":
          'import "@decaf-ts/harness-core/ui"; import "@decaf-ts/harness-core/ui/markdown"; import "@decaf-ts/harness-core/shared";',
        "ui/git.ts": 'import "@decaf-ts/harness-git/ui"; import "@decaf-ts/harness-core/backend";',
      })
    ).toEqual([
      "shared/x.ts -> node:path",
      "ui/x.ts -> ../backend/index.js",
      "backend/x.ts -> @angular/core",
      "ui/helpers/y.ts -> playwright-core",
      "ui/git.ts -> @decaf-ts/harness-git/ui",
      "ui/git.ts -> @decaf-ts/harness-core/backend",
    ]);
  });
});
