/**
 * @module harness/tests/unit/structure/plugin-list.test
 * @summary The plugins of the application come from a generated list (`bin/plugin-list.mjs`): it holds every
 * plugin with `src/ui/plugin.ts` but the ones marked `decaf.plugin.reference`, and no other file of the application names one of them, the providers
 * contract, the client of the custom commands, the workspace settings, the files contract, the generated UI and the Usage page apart.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import ts from "typescript";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const SCRIPT = join(ROOT, "bin/plugin-list.mjs");
const APP = "src/frontend/src/app";
const LIST = `${APP}/plugins/plugins.generated.ts`;

/** What the chat, the preferences and two sections ask providers from outside the injector of the plugin. */
const PROVIDERS_CONTRACT =
  /^import \{ (provideHarnessProviders|ProvidersClient, providersApiOf) \} from ["']@decaf-ts\/harness-providers\/ui\/shell["'];$/gm;

/** The chat expands a typed custom command with the client of the plugin, from outside its injector. */
const COMMANDS_CONTRACT = /^import \{ CustomCommandsClient \} from ["']@decaf-ts\/harness-commands\/ui\/shell["'];$/gm;

/** The workspace settings are a group of the general ones, which the application draws and stores by hand; the
 * application also binds the page service, its route guard and the Home workspaces list. */
const WORKSPACES_CONTRACT =
  /^import (type )?\{ (WORKSPACE_SECTION|DcfHarnessWorkspacesApprovalPinComponent|workspaceSettingsValues|WorkspaceSettingsValues|WorkspaceService|leaveWorkspaceGuard|HarnessWorkspacesList|DcfHarnessConversationService|DcfHarnessWorkspacesFirstComponent) \} from ["']@decaf-ts\/harness-workspaces\/ui(\/shell)?["'];$/gm;

/** The "File mentions" group of the general settings, and what the chat and the generated UI ask the files plugin. */
const FILES_CONTRACT =
  /^import (type )?\{ (FILES_SECTION|provideHarnessFiles|AtFileSettings, AtFileSettingsUpdate) \} from ["']@decaf-ts\/harness-files\/ui(\/shell)?["'];$/gm;

/** The application sets the routes of the generated UI and hands the file preview its mermaid component. */
const GENUI_CONTRACT =
  /^import \{ provideGenui \} from ["']@decaf-ts\/harness-genui\/ui\/shell["'];$|useValue: \(\) => import\('@decaf-ts\/harness-genui\/ui'\)\.then\(\(m\) => m\.\w+\),$/gm;

/** The settings page mounts the installed-engines list of the generated UI under its form. */
const GENUI_ENGINES_CONTRACT =
  /^import \{ DcfHarnessGenuiEnginesComponent \} from ["']@decaf-ts\/harness-genui\/ui["'];$/gm;

/** The application binds the tokens and the service of the chat, and the two transports take their contracts. */
const CHAT_CONTRACT = /^import (type )?\{[^}]*\} from ["']@decaf-ts\/harness-chat\/(shared|ui\/shell)["'];$/gm;

/** The Workspace page mounts the screen of the workspaces plugin, its side menu host, its top bar host and the bottom part; the Orchestration page mounts its panes. */
const WORKSPACE_PAGE_CONTRACT = /^import \{ (DcfHarnessWorkspacesInfoComponent, DcfHarnessWorkspacesPanesComponent|DcfHarnessWorkspacesPanesComponent|DcfHarnessWorkspacesSidebarComponent|DcfHarnessWorkspacesBottomComponent, HarnessWorkspaceTopbarHostComponent) \} from ["']@decaf-ts\/harness-workspaces\/ui["'];$/gm;

/** The shell and the Settings menu draw the actions of the Workspace side menu, light enough for the first load. */
const WORKSPACES_MENU_CONTRACT = /^import \{ DcfHarnessWorkspacesActionsComponent \} from ["']@decaf-ts\/harness-workspaces\/ui\/menu["'];$/gm;

/** The shell, the pages and the onboarding window mount what the core plugin gives every screen. */
const CORE_CONTRACT = /^(import|export) (type )?\{[^}]*\} from ["']@decaf-ts\/harness-core\/(ui(\/[a-z-]+)?|shell|shared)["'];$/gm;

/** The Usage page draws the layout of the usage plugin. */
const USAGE_CONTRACT = /^import \{ UsageLayoutModel \} from ["']@decaf-ts\/harness-usage\/ui["'];$/gm;

/** The Projects page draws the screen of the projects plugin. */
const PROJECTS_CONTRACT = /^import \{ HarnessProjectsPage \} from ["']@decaf-ts\/harness-projects\/ui["'];$/gm;

/** The Orchestration page mounts the views of the board plugin and its bar. */
const BOARD_CONTRACT = /^import \{ (DcfHarnessBoardViewsComponent|OrchestrationBarModel)(, (DcfHarnessBoardViewsComponent|OrchestrationBarModel))? \} from ["']@decaf-ts\/harness-board\/ui["'];$/gm;

/** The Team run page mounts the run screen of the agents plugin. */
const AGENTS_TEAM_RUN_CONTRACT = /^import \{ DcfHarnessAgentsRunComponent \} from ["']@decaf-ts\/harness-agents\/ui["'];$/gm;

/** The Workflows page mounts the canvas of the studio-workflows plugin. */
const WORKFLOWS_CONTRACT = /^import \{ HarnessWorkflowCanvas \} from ["']@decaf-ts\/harness-studio-workflows\/ui["'];$/gm;

/** The Prompt Studio page mounts the workspace of the prompt-studio plugin and guards leaving a dirty evaluator form. */
const PROMPT_STUDIO_CONTRACT =
  /^import \{ DcfHarnessPromptStudioWorkspaceComponent \} from ["']@decaf-ts\/harness-prompt-studio\/ui["'];$|^import \{ leavePromptStudioGuard \} from ["']@decaf-ts\/harness-prompt-studio\/ui\/shell["'];$/gm;

/** The desktop panel page mounts the panel of the voice plugin, which takes the whole body. */
const VOICE_PANEL_CONTRACT = /^import \{ DcfHarnessVoicePanelComponent \} from ["']@decaf-ts\/harness-voice\/ui["'];$/gm;

/** The application opens the side panel from outside its injector, mounts its tabs and registers the stub cards. */
const SIDE_PANEL_CONTRACT = /^import (type )?\{[^}]*\} from ["']@decaf-ts\/harness-side-panel\/(ui|ui\/shell)["'];$/gm;

/** The webhooks tab of the Git settings page, which the registry joins to the section of the git plugin. */
/**
 * The recovery services and the API client take the recovery types from the session-auto-resume
 * plugin (types only); the contract mirror names the package in its descriptor.
 */
const recoveryTypesOnly = (text: string): string =>
  text
    .replace(CORE_CONTRACT, "")
    .replace(/^import type \{[^}]*\} from ["']@decaf-ts\/harness-session-auto-resume\/ui["'];$/gm, "")
    .replace(/^ {2}packageName: "@decaf-ts\/harness-session-auto-resume",$/gm, "");

const WEBHOOK_CONTRACT = /^import \{ WEBHOOK_SECTION \} from ["']@decaf-ts\/harness-webhook\/ui["'];$/gm;

const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const manifests = readdirSync(join(ROOT, "plugins"))
  .filter((folder) => existsSync(join(ROOT, "plugins", folder, "src/ui/plugin.ts")))
  .map((folder) => JSON.parse(read(`plugins/${folder}/package.json`)));
const packages = manifests.filter(({ decaf }) => !decaf.plugin.reference).map(({ name }) => name as string);
const references = manifests.filter(({ decaf }) => decaf.plugin.reference).map(({ name }) => name as string);

describe("the list of plugins of the application", () => {
  it("holds the plugins that have src/ui/plugin.ts", () => {
    expect(packages).toEqual(["@decaf-ts/harness-agents", "@decaf-ts/harness-board", "@decaf-ts/harness-browser", "@decaf-ts/harness-chat", "@decaf-ts/harness-commands", "@decaf-ts/harness-core", "@decaf-ts/harness-evals", "@decaf-ts/harness-files", "@decaf-ts/harness-genui", "@decaf-ts/harness-git", "@decaf-ts/harness-hooks", "@decaf-ts/harness-memory", "@decaf-ts/harness-modlens", "@decaf-ts/harness-open-in-app", "@decaf-ts/harness-projects", "@decaf-ts/harness-prompt-studio", "@decaf-ts/harness-providers", "@decaf-ts/harness-remote", "@decaf-ts/harness-runners", "@decaf-ts/harness-session-auto-resume", "@decaf-ts/harness-side-panel", "@decaf-ts/harness-skills", "@decaf-ts/harness-slack", "@decaf-ts/harness-studio-workflows", "@decaf-ts/harness-terminal", "@decaf-ts/harness-usage", "@decaf-ts/harness-voice", "@decaf-ts/harness-webhook", "@decaf-ts/harness-workflow", "@decaf-ts/harness-workspaces"]);
    expect(references).toEqual(["@decaf-ts/harness-dummy"]);
    const imported = [...read(LIST).matchAll(/^import \{ \w+ \} from "(.+)\/ui\/shell";$/gm)].map(([, name]) => name);
    expect(imported).toEqual(packages);
  });

  it("gives the build a path to an existing file for every package of the list", () => {
    const config = `${APP}/plugins/tsconfig.browser-app.json`;
    const { options } = ts.parseJsonConfigFileContent(ts.readConfigFile(join(ROOT, config), ts.sys.readFile).config, ts.sys, join(ROOT, APP, "plugins"));
    const imported = [...read(LIST).matchAll(/from "(.+\/ui\/shell)";$/gm)].map(([, name]) => name);
    expect(imported.length).toBeGreaterThan(0);
    const resolves = (name: string) => (options.paths?.[name] ?? []).some((path) => existsSync(resolve(options.baseUrl ?? join(ROOT, APP, "plugins"), path)));
    expect(imported.filter((name) => !resolves(name))).toEqual([]);
  });

  it("is the only file of the application that names them", () => {
    const files = readdirSync(join(ROOT, APP), { recursive: true, encoding: "utf8" })
      .map((file) => `${APP}/${file}`)
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts") && file !== LIST);
    const imports = packages.map((name) => new RegExp(`["']${name}(/[^"']*)?["']`));
    expect(files.filter((file) => imports.some((name) => name.test(recoveryTypesOnly(read(file).replace(PROVIDERS_CONTRACT, "").replace(WORKSPACES_CONTRACT, "").replace(COMMANDS_CONTRACT, "").replace(FILES_CONTRACT, "").replace(GENUI_CONTRACT, "").replace(GENUI_ENGINES_CONTRACT, "").replace(USAGE_CONTRACT, "").replace(PROJECTS_CONTRACT, "").replace(BOARD_CONTRACT, "").replace(VOICE_PANEL_CONTRACT, "").replace(AGENTS_TEAM_RUN_CONTRACT, "").replace(WORKFLOWS_CONTRACT, "").replace(PROMPT_STUDIO_CONTRACT, "").replace(WEBHOOK_CONTRACT, "").replace(CHAT_CONTRACT, "").replace(SIDE_PANEL_CONTRACT, "").replace(WORKSPACE_PAGE_CONTRACT, "").replace(WORKSPACES_MENU_CONTRACT, "")))))).toEqual([]);

    expect(read(`${APP}/app.config.ts`)).toContain("provideHarnessPlugins(HARNESS_PLUGINS, true)");
  });

  it("no file of the application, its build or the catalogue names a reference plugin", () => {
    const files = [
      ...["src", "plugins/extensions-marketplace/src"].flatMap((folder) =>
        readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`)
      ),
      "src/frontend/tsconfig.json",
    ].filter((file) => /\.(ts|json|css|html)$/.test(file) && !/\.spec\.ts$|node_modules|\/dist\/|\.angular/.test(file));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((file) => /harness-dummy|plugins\/dummy/.test(read(file)))).toEqual([]);
  });

  it("is written before the start, the builds and the front-end tests", () => {
    const { scripts } = JSON.parse(read("package.json"));
    for (const script of ["prebuild", "prebuild:prod", "start:web"]) expect(scripts[script]).toContain("npm run plugin-list");
    for (const runner of ["bin/ng-serve.mjs", "bin/vite-runner.mjs"]) expect(read(runner)).toMatch(/^\s*writePluginList\(/m);
  });

  it("gets a plugin added to the folder, in the order of the folders, and refuses one without its class", () => {
    const root = mkdtempSync(join(tmpdir(), "plugin-list-"));
    const add = (folder: string, code: string, plugin = {}) => {
      mkdirSync(join(root, "plugins", folder, "src/ui"), { recursive: true });
      writeFileSync(join(root, "plugins", folder, "package.json"), JSON.stringify({ name: `@x/${folder}`, decaf: { plugin } }));
      writeFileSync(join(root, "plugins", folder, "src/ui/plugin.ts"), code);
    };
    mkdirSync(join(root, APP, "plugins"), { recursive: true });
    mkdirSync(join(root, "plugins/server-only"), { recursive: true });
    add("b", "export class BPlugin extends HarnessPlugin {}\n");
    add("a", "export class APlugin extends HarnessPlugin {}\n");
    add("example", "export class ExamplePlugin extends HarnessPlugin {}\n", { reference: true });
    execFileSync(process.execPath, [SCRIPT], { cwd: root });
    const list = readFileSync(join(root, LIST), "utf8");
    expect(list).toContain('import { APlugin } from "@x/a/ui/shell";\nimport { BPlugin } from "@x/b/ui/shell";\n');
    expect(list).toContain("[new APlugin(), new BPlugin()]");
    expect(list).not.toContain("Example");
    add("c", "export const nothing = 1;\n");
    expect(spawnSync(process.execPath, [SCRIPT], { cwd: root }).status).toBe(1);
    expect(readFileSync(join(root, LIST), "utf8")).toBe(list);
  });
});
