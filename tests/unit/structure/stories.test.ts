/**
 * @module harness/tests/unit/structure/stories.test
 * @summary The Storybook of the harness: its setup, and that every story moved from `for-angular` is beside its component.
 * `stories.moved.json` was read from `for-angular` at `334ad371`, the last commit that had them.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import * as ts from "typescript";

import moved from "./stories.moved.json";
import { uiFolders } from "../../support/ui-folders";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
/** Their component left the harness with the old providers screen, before the stories came. */
const GONE = [
  "harness-provider-manager.stories.ts",
  "harness-providers-page.stories.ts",
  // Its component left with the Teams tab of the agents plugin, which the new agents/teams screens replace.
  "harness-agent-hierarchy-page.stories.ts",
];

const folders = [...uiFolders(), "src/frontend/src/app/pages"];
const uiFiles = folders.flatMap((folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`),
);
const stories = uiFiles.filter((file) => file.endsWith(".stories.ts"));

/** The files of the program of a tsconfig. */
function program(config: string): string[] {
  const path = join(ROOT, config);
  const { config: json, error } = ts.readConfigFile(path, (file) => ts.sys.readFile(file));
  expect(error).toBeUndefined();
  return ts.parseJsonConfigFileContent(json, ts.sys, dirname(path)).fileNames.map((file) => relative(ROOT, file));
}

describe("the Storybook of the harness", () => {
  it("GU1: serves on 6007 with the styles, the texts and the palettes of the application", () => {
    const { architect } = JSON.parse(read("src/frontend/angular.json")).projects["harness-client"];
    const tailwind = (list: string[]): string[] => list.map((file) => file.replace("../../.storybook/tailwind.css", "src/tailwind.css"));
    expect(architect.storybook.options.port).toBe(6007);
    for (const target of ["storybook", "build-storybook"])
      expect(tailwind(architect[target].options.styles)).toEqual(architect.build.options.styles);
    expect(read(".storybook/tailwind.css")).toContain("src/frontend/src/tailwind.css");
    // The providers the test asserts live in setup.ts, shared by preview.ts and the stories spec.
    const preview = read(".storybook/preview.ts") + read(".storybook/setup.ts");
    expect(preview).toContain("prefix: './assets/i18n/'");
    expect(preview).toMatch(/colorScheme:[\s\S]*value: 'light'[\s\S]*value: 'dark'/);
  });

  it("GU2: reads the stories of the plugins, of the core UI and of the application pages by pattern", () => {
    expect(read(".storybook/main.ts")).toContain(
      "stories: ['../src/ui/**/*.stories.ts', '../plugins/*/src/ui/**/*.stories.ts', '../src/frontend/src/app/pages/**/*.stories.ts']",
    );
    expect(stories.length).toBeGreaterThan(60);
  });

  it("GU3: holds every moved story, with its title and its variations", () => {
    const here = new Map(stories.map((file) => [basename(file), read(file)]));
    for (const [file, { title, stories: names }] of Object.entries(moved)) {
      const text = here.get(file);
      if (GONE.includes(file)) {
        expect({ file, moved: text !== undefined }).toEqual({ file, moved: false });
        continue;
      }
      const found = [...(text ?? "").matchAll(/^export const (\w+)/gm)].map(([, name]) => name);
      expect({ file, title: text?.includes(`title: '${title}'`), lost: names.filter((name) => !found.includes(name)) }).toEqual({
        file,
        title: true,
        lost: [],
      });
    }
    const old = /@decaf-ts\/for-angular\/(gen-ui|files|slots|harness-ui|primitives)|for-angular\/src/;
    expect([...here].filter(([, text]) => old.test(text)).map(([file]) => file)).toEqual([]);
  });

  it("GU4: stays out of the application and of the plugins that are published", () => {
    const configs = [
      "src/frontend/src/app/plugins/tsconfig.browser-app.json",
      "src/frontend/tsconfig.app.json",
      ...readdirSync(join(ROOT, "plugins")).map((id) => `plugins/${id}/tsconfig.json`).filter((file) => existsSync(join(ROOT, file))),
    ];
    const found = configs.flatMap((config) =>
      program(config).filter((file) => /\.stories(\.spec)?\.ts$|^src\/ui\/stories\//.test(file)).map((file) => `${config}: ${file}`),
    );
    expect(found).toEqual([]);
  });

  it("GU5: puts a story in the folder of the component it shows", () => {
    const wrong = stories.filter((file) => {
      const component = /^ {2}component: (\w+)/m.exec(read(file))?.[1];
      const folder = dirname(file);
      return !uiFiles.some(
        (other) =>
          dirname(other) === folder && /\.ts$/.test(other) && !/\.(stories|spec)\.ts$/.test(other) && read(other).includes(`export class ${component}`),
      );
    });
    expect(wrong).toEqual([]);
  });
});
