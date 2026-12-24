/**
 * What every plugin of `plugins/` must have, so that who writes one gets it right. The plugins come from the folder:
 * a new one is checked from its first commit, with no problem allowed. The rules are in `plugin-rules.ts`.
 *
 * Not here, because another test of this folder checks it for every plugin: the positions of a settings layout by
 * name, and the folder with no theme (`settings-layouts`); the list of plugins and the shell entry in the config of
 * the build (`plugin-list`); that every UI spec runs (`ui-specs-run`).
 */
import { resolve } from "node:path";
import { checkPlugins, compare, readRepository, RULES, type Pending, type Problem, type Rule } from "./plugin-rules";

/** What fails today, by plugin, rule and what has the problem. It only goes down: correct the plugin, then take the name out. */
const PENDING: Pending = {
  browser: { "public-api": ["DcfHarnessBrowserChromeInstallComponent", "BrowserPanelComponent"] },
  chat: { "component-spec": ["DcfHarnessChatAtFilePickerComponent", "DcfHarnessChatMarkdownComponent", "DcfHarnessChatMicButtonComponent", "DcfHarnessChatNavigationComponent"] },
  commands: {
    "public-api": ["DcfHarnessCommandsFormComponent", "DcfHarnessCommandsImportComponent"],
    "component-spec": ["DcfHarnessCommandsFormComponent", "DcfHarnessCommandsImportComponent", "DcfHarnessCommandsListComponent"],
  },
  core: { "component-spec": ["DcfHarnessSettingsFormComponent", "DcfHarnessSettingsPreviewComponent"] },
  // The server registers both models (`registerConsole` of the bundle) when the console is on.
  creator: {
    "table-place": ["CreatorRequest", "CreatorAuditEvent"],
    "backend-expose": ["CreatorRequest", "CreatorAuditEvent"],
  },
  files: { "public-api": ["DcfHarnessFileEditorComponent", "DcfHarnessFilesExtrasComponent", "DcfHarnessFileFrameComponent", "HarnessWorkspaceFilesTab"] },
  git: { "component-spec": ["DcfHarnessGitCommitRowsComponent", "DcfHarnessGitSessionComponent"] },
  memory: { "shared-import": ["src/shared/defaults.ts imports node:crypto"] },
  providers: {
    "public-api": ["DcfHarnessProvidersAccordionComponent", "DcfHarnessProvidersQuotaComponent", "DcfHarnessProvidersListComponent", "DcfHarnessProvidersModelsComponent", "DcfHarnessProvidersPaneComponent"],
    "component-spec": ["DcfHarnessProvidersAccordionComponent", "DcfHarnessProvidersQuotaComponent", "DcfHarnessProvidersListComponent", "DcfHarnessProvidersModelsComponent", "DcfHarnessProvidersPaneComponent"],
  },
  skills: { "component-spec": ["DcfHarnessSkillsPreferencesComponent"] },
  voice: {
    "public-api": ["DcfHarnessVoiceAccelerationComponent", "DcfHarnessVoiceCaptureTestComponent", "DcfHarnessVoiceHealthComponent", "DcfHarnessVoiceMicrophoneComponent", "DcfHarnessVoiceModelsComponent", "DcfHarnessVoiceRecognitionComponent", "DcfHarnessVoiceShortcutComponent", "DcfHarnessVoiceStateComponent"],
    "component-spec": ["DcfHarnessVoiceAccelerationComponent", "DcfHarnessVoiceCaptureTestComponent", "DcfHarnessVoiceHealthComponent", "DcfHarnessVoiceMicrophoneComponent", "DcfHarnessVoiceModelsComponent", "DcfHarnessVoiceRecognitionComponent", "DcfHarnessVoiceShortcutComponent", "DcfHarnessVoiceStateComponent"],
    "component-dynamic": ["DcfHarnessVoiceCaptureBarComponent"],
  },
  workspaces: { agents: ["AGENTS.md"] },
};

type Files = Record<string, string | undefined>;

const P = "plugins/demo";
const PART = `${P}/src/ui/components/part/part.component`;
const LAYOUT = `${P}/src/ui/layout/DemoLayoutModel.ts`;
const SHARED = `${P}/src/shared/models/DemoSettings.ts`;
const BACKEND = `${P}/src/backend/models/DemoRow.ts`;

const MANIFEST = {
  name: "@decaf-ts/harness-demo",
  exports: { ".": "./dist/index.js", "./ui": "./dist/shared/index.js" },
  decaf: { plugin: { id: "demo" } },
  peerDependencies: { "@angular/core": "^21.0.0" },
  peerDependenciesMeta: { "@angular/core": { optional: true } },
};
const manifest = (change: object): string => JSON.stringify({ ...MANIFEST, ...change }, null, 2);
const paths = (...entries: string[]): string =>
  JSON.stringify({ compilerOptions: { paths: Object.fromEntries(entries.map((entry) => [`@decaf-ts/harness-demo/${entry}`, [`../../${P}/src/${entry === "ui" ? "ui/public-api" : entry}.ts`]])) } });

const DATA = `
  import { column, pk, table } from "@decaf-ts/core";
  import { Model, model, required } from "@decaf-ts/decorator-validation";
  import { hideOn, uichild, uielement, uilayout, uilayoutprop, uimodel, uionclick } from "@decaf-ts/ui-decorators";
  import { panel } from "@decaf-ts/ui-decorators/plugin";
  import { odd } from "../validators";
`;
const SCREEN_DATA = `${DATA}
  import { HarnessLayoutModel, uislot } from "@harness/slots";
  import { PartComponent } from "../components/part/part.component";
`;
const component = (change: { selector?: string; dynamic?: string; body?: string; options?: string } = {}): string => `
  import { Component, HostListener } from "@angular/core";
  import { Dynamic } from "@decaf-ts/for-angular";
  import { uielement } from "@decaf-ts/ui-decorators";
  ${change.dynamic ?? "@Dynamic()"}
  @Component({ selector: "${change.selector ?? "ngx-decaf-harness-demo-part"}", templateUrl: "./part.component.html" })
  export class PartComponent { ${change.body ?? '@HostListener("click") click(): void {}'} }`;
const layouts = (inner: string, main = "@uislot(DemoHeadModel, { gap: 1 }) override top!: string; @uislot(PartComponent) override main!: string;"): string => `${SCREEN_DATA}
  @uilayout("ngx-decaf-section", 1) @model()
  export class DemoHeadModel extends Model { ${inner} }
  @uilayout("ngx-decaf-section", 1) @model()
  export class DemoLayoutModel extends HarnessLayoutModel { static readonly ownCard = true; ${main} }`;
const INNER = `
  @uielement("ngx-decaf-button", {}) @uionclick(() => 1) @uilayoutprop("auto", 1) left!: string;
  @uichild(DemoBodyModel.name, "ngx-decaf-section", {}) main!: string;
  @uislot(PartComponent, {}, { layout: 1 }) right!: string;`;
const settings = (extra = "", head = ""): string => `${DATA}
  @table("demo") @panel({ id: "demo.settings" }) @uimodel("ngx-decaf-crud-form") ${head} @model()
  export class DemoSettings extends Model { @pk() @hideOn("create") @uielement("ngx-decaf-crud-field") id!: string; @odd() @required() reply!: string; ${extra} }`;
const row = (extra = "@required()", closed = '@expose("never")'): string => `${DATA}
  import { expose } from "@decaf-ts/for-nest";
  @table("demo_row") @model() ${closed}
  export class DemoRow extends Model { @pk() id!: string; @column() ${extra} text!: string; }`;

/** A plugin that follows every rule. */
const GOOD: Files = {
  [`${P}/README.md`]: "",
  [`${P}/AGENTS.md`]: "",
  [`${P}/package.json`]: manifest({}),
  [`${P}/tsconfig.json`]: '{ "include": ["src"], "exclude": ["dist", "src/ui"] }',
  [`${P}/src/index.ts`]: 'export * from "./backend/service";',
  [`${P}/src/shared/contracts.ts`]: 'import { Model } from "@decaf-ts/decorator-validation"; export const limit = 1;',
  [SHARED]: settings(),
  [BACKEND]: row(),
  [`${P}/src/backend/service.ts`]: 'import { readFile } from "node:fs/promises"; import { Module } from "@nestjs/common"; import { limit } from "../shared/contracts.js";',
  [`${P}/src/ui/shell.ts`]: 'export * from "./plugin";',
  [`${P}/src/ui/plugin.ts`]: `${DATA} @panel({ id: "demo.settings" }) export class DemoPlugin extends HarnessPlugin { readonly id = "demo"; }`,
  [`${P}/src/ui/panels.ts`]: `${DATA} @panel({ id: "demo.part" }) export class DemoPanel { static components = {}; }`,
  [`${P}/src/ui/public-api.ts`]: 'export * from "./components/part/index.js"; export { DemoLayoutModel } from "./layout/DemoLayoutModel";',
  [`${P}/src/ui/components/part/index.ts`]: 'export { PartComponent } from "./part.component";',
  [`${P}/src/ui/i18n/en.json`]: '{ "a": { "b": "B" } }',
  [`${P}/src/ui/i18n/pt.json`]: '{ "a": { "b": "Bê" } }',
  [`${P}/src/ui/handlers/head.handler.ts`]: "export class HeadHandler extends NgxEventHandler {}",
  [`${PART}.ts`]: component(),
  [`${PART}.html`]: "",
  [`${PART}.spec.ts`]: 'import { row } from "../../../backend/service"; @Component({ selector: "x" }) class Host {}',
  [`${P}/src/ui/components/part/README.md`]: "",
  [LAYOUT]: layouts(INNER),
  "src/frontend/tsconfig.json": paths("ui", "ui/shell"),
  "src/frontend/tsconfig.spec.json": paths("ui", "ui/shell"),
  "src/frontend/src/app/plugins/tsconfig.browser-app.json": paths("ui"),
  "src/frontend/src/tailwind.css": `@source "../../../${P}/src/ui/**/*.{html,ts}";`,
};

/** The problems of the good plugin with some files changed; `undefined` takes one away. */
function problemsOf(change: Files = {}): Problem[] {
  const files = Object.entries({ ...GOOD, ...change }).filter((entry): entry is [string, string] => entry[1] !== undefined);
  return checkPlugins(new Map(files));
}
/** The files of the plugin in another folder, which its text names too. */
const moved = (id: string): Files =>
  Object.fromEntries(Object.entries(GOOD).flatMap(([file, text]) => [[file, undefined], [file.replace(P, `plugins/${id}`), text!.replaceAll(P, `plugins/${id}`)]]));

/** The frontend configs with an entry in another file. */
const wiredTo = (from: string, to: string): Files =>
  Object.fromEntries(Object.entries(GOOD).filter(([file]) => file.startsWith("src/frontend/tsconfig") || file.includes("browser-app")).map(([file, text]) => [file, text!.replace(from, to)]));

const HEAD = '@uielement("ngx-decaf-button", {})';

/** What breaks each rule, and only it. */
const BROKEN: [Rule, string, Files][] = [
  ["readme", "no file", { [`${P}/README.md`]: undefined }],
  ["manifest", "no decaf.plugin", { [`${P}/package.json`]: manifest({ decaf: {} }) }],
  ["table-place", "beside the service", { [BACKEND]: undefined, [`${P}/src/backend/rows/models.ts`]: row() }],
  ["shared-import", "a Node module", { [`${P}/src/shared/contracts.ts`]: 'import { join } from "node:path";' }],
  ["shared-import", "a Node module with no prefix", { [`${P}/src/shared/contracts.ts`]: 'export { join } from "path";' }],
  ["shared-import", "Angular", { [`${P}/src/shared/contracts.ts`]: 'const core = import("@angular/core");' }],
  ["shared-import", "NestJS", { [`${P}/src/shared/contracts.ts`]: "import '@nestjs/common';" }],
  ["ui-backend", "ui to backend", { [`${P}/src/ui/shell.ts`]: 'import type { Row } from "../backend/service";' }],
  ["ui-backend", "ui to the backend of another package", { [`${P}/src/ui/shell.ts`]: 'export * from "@decaf-ts/harness-git/backend";' }],
  ["ui-backend", "backend to ui", { [`${P}/src/backend/service.ts`]: 'import { x } from "../ui/shell.js";' }],
  ["agents", "no file", { [`${P}/AGENTS.md`]: undefined }],
  ["shell", "no file", { ...wiredTo("ui/shell.ts", "ui/plugin.ts"), [`${P}/src/ui/shell.ts`]: undefined }],
  ["plugin", "no file", { [`${P}/src/ui/plugin.ts`]: undefined }],
  ["texts", "a key only in English", { [`${P}/src/ui/i18n/pt.json`]: '{ "a": {} }' }],
  ["texts", "one language", { [`${P}/src/ui/i18n/pt.json`]: undefined }],
  ["server-tsconfig", "ui compiled by the server", { [`${P}/tsconfig.json`]: '{ "include": ["src"], "exclude": ["dist"] }' }],
  ["public-api", "a component not exported", { [`${P}/src/ui/public-api.ts`]: 'export type { PartComponent } from "./components/part/part.component";' }],
  ["public-api", "no file", { ...wiredTo("public-api", "index"), [`${P}/src/ui/public-api.ts`]: undefined, [`${P}/src/ui/index.ts`]: GOOD[`${P}/src/ui/public-api.ts`] }],
  ["ui-export", "no entry", { [`${P}/package.json`]: manifest({ exports: {} }) }],
  ["angular-peers", "a dependency", { [`${P}/package.json`]: manifest({ dependencies: { "@angular/forms": "^21.0.0" } }) }],
  ["angular-peers", "a peer not optional", { [`${P}/package.json`]: manifest({ peerDependenciesMeta: {} }) }],
  ["frontend-paths", "no shell in the specs", { "src/frontend/tsconfig.spec.json": paths("ui") }],
  ["frontend-paths", "a path to no file", wiredTo("public-api", "nothing")],
  ["tailwind-source", "no line", { "src/frontend/src/tailwind.css": "" }],
  ["component-html", "no file", { [`${PART}.html`]: undefined }],
  ["component-spec", "no file", { [`${PART}.spec.ts`]: undefined }],
  ["component-readme", "no file", { [`${P}/src/ui/components/part/README.md`]: undefined }],
  ["component-dynamic", "no @Dynamic", { [`${PART}.ts`]: component({ dynamic: "" }) }],
  ["component-selector", "another prefix", { [`${PART}.ts`]: component({ selector: "ngx-decaf-part" }) }],
  ["shared-model", "@uichild", { [SHARED]: settings("@uichild(DemoSettings.name, \"x\") top!: string;") }],
  ["backend-model", "@uielement", { [BACKEND]: row(HEAD) }],
  ["layout-position", "@uielement", { [LAYOUT]: layouts(INNER, `${HEAD} override main!: string;`) }],
  ["layout-position", "a layout out of the folder, through a base", {
    [`${P}/src/ui/views/ViewModel.ts`]: `${DATA} @uilayout("ngx-decaf-section", 1) @model() export class ViewModel extends DemoLayoutModel { @uichild(DemoHeadModel.name, "x") override top!: string; }`,
  }],
  ["layout-width", "with @uislot in an inner class", { [LAYOUT]: layouts('@uislot(PartComponent) @uilayoutprop("full") left!: string;') }],
  ["layout-width", "in the main layout", { [LAYOUT]: layouts(INNER, '@uilayoutprop("full") override main!: string;') }],
  ["one-per-position", "two on a property", { [LAYOUT]: layouts(`@uislot(PartComponent) ${HEAD} left!: string;`) }],
  ["one-per-position", "a component over a model of the base", {
    [`${P}/src/ui/layout/WideModel.ts`]: `${SCREEN_DATA} @uilayout("ngx-decaf-section", 1) @model() export class WideModel extends DemoLayoutModel { @uislot(PartComponent) override top!: string; }`,
  }],
  ["panel-class", "another decorator on the class", { [`${P}/src/ui/plugin.ts`]: `${DATA} @model() @panel({}) export class DemoPlugin {}` }],
  ["panel-class", "a decorator on a property", { [`${P}/src/ui/panels.ts`]: `${DATA} @panel({}) export class DemoPanel { ${HEAD} top!: string; }` }],
  ["component-decorator", "a property", { [`${PART}.ts`]: component({ body: `${HEAD} top!: string;` }) }],
  ["handler-decorator", "a class", { [`${P}/src/ui/handlers/head.handler.ts`]: "@Injectable() export class HeadHandler extends NgxEventHandler {}" }],
  ["model-or-layout", "both", { [LAYOUT]: `${layouts(INNER)} @uimodel("form") @uilayout("ngx-decaf-section", 1) @model() export class BothModel extends Model {}` }],
  ["unique-name", "two plugins", {
    "plugins/other/README.md": "",
    "plugins/other/package.json": manifest({}),
    "plugins/other/src/backend/models/DemoRow.ts": row(),
  }],
  ["shared-import", "../backend/service", { [`${P}/src/shared/contracts.ts`]: 'export * from "../backend/service";' }],
  ["shared-import", "../ui/shell", { [`${P}/src/shared/contracts.ts`]: 'export * from "../ui/shell";' }],
  ["shared-import", "@harness/slots", { [`${P}/src/shared/contracts.ts`]: 'export * from "@harness/slots";' }],
  ["shared-import", "@harness/ui", { [`${P}/src/shared/contracts.ts`]: 'export * from "@harness/ui";' }],
  ["shared-import", "@decaf-ts/harness-git/ui", { [`${P}/src/shared/contracts.ts`]: 'export * from "@decaf-ts/harness-git/ui";' }],
  ["shared-import", "@decaf-ts/harness-git/backend", { [`${P}/src/shared/contracts.ts`]: 'export * from "@decaf-ts/harness-git/backend";' }],
  ["shared-import", "the root entry, by package", { [`${P}/src/shared/contracts.ts`]: 'import type { Row } from "@decaf-ts/harness-git";' }],
  ["shared-import", "the root entry, by ../index", { [`${P}/src/shared/contracts.ts`]: 'export * from "../index";' }],
  ["ui-backend", "the root entry, by package", { [`${P}/src/ui/shell.ts`]: 'export * from "@decaf-ts/harness-demo";' }],
  ["ui-backend", "the root entry, by ../index", { [`${P}/src/ui/shell.ts`]: 'import type { Row } from "../index.js";' }],
  ["direct-form", "a call as the base of a layout", { [LAYOUT]: `${layouts(INNER)} export class OddModel extends mix(HarnessLayoutModel) {}` }],
  ["direct-form", "a call as the base of a model", { [SHARED]: settings().replace("extends Model", "extends mix(Model)") }],
  ["model-class", "a table with no @model", { [BACKEND]: row().replace("@model()", "") }],
  ["model-class", "a form with no @model", { [SHARED]: settings().replace(" @model()", "") }],
  ["model-class", "a layout with no @uilayout", { [LAYOUT]: layouts(INNER).replace('@uilayout("ngx-decaf-section", 1) @model()\n  export class DemoLayoutModel', "@model()\n  export class DemoLayoutModel") }],
  ["model-class", "an inner class with no @model", { [LAYOUT]: layouts(INNER).replace("@model()", "") }],
  ["backend-expose", "a table open to a generated route", { [BACKEND]: row("@required()", "") }],
  ["direct-form", "a namespace import of decorators", { [LAYOUT]: `import * as ui from "@decaf-ts/ui-decorators"; ${layouts(INNER)} @ui.uimodel("form") export class OddModel {}` }],
  ["direct-form", "a namespace import of bases", { [LAYOUT]: `import * as slots from "@harness/slots"; ${layouts(INNER)} export class OddModel extends slots.HarnessLayoutModel {}` }],
  ["direct-form", "a default import under another name", { [LAYOUT]: `import slot from "@harness/slots"; ${layouts(INNER, "@slot(PartComponent) override main!: string;")}` }],
  ["direct-form", "an anonymous default class", { [LAYOUT]: `${layouts(INNER)} export default class extends Model {}` }],
  ["direct-form", "a class expression", { [LAYOUT]: `${layouts(INNER)} export const OddModel = class extends Model {};` }],
  ["direct-form", "a decorator a local file exports again", {
    [`${P}/src/ui/layout/slot.ts`]: 'export { uislot as place } from "@harness/slots";',
    [LAYOUT]: `import { place } from "./slot"; ${layouts(INNER, "@place(PartComponent) override main!: string;")}`,
  }],
  ["shared-model", "@uionclick", { [SHARED]: settings("@uionclick(() => 1) top!: string;") }],
  ["shared-model", "@uionrender", { [SHARED]: `import { uionrender } from "@decaf-ts/ui-decorators"; ${settings("@uionrender(() => 1) top!: string;")}` }],
  ["layout-width", "with @uichild", { [LAYOUT]: layouts('@uichild(DemoHeadModel.name, "x", {}) @uilayoutprop("full") left!: string;') }],
  ["layout-position", "@uichild on a main layout", { [LAYOUT]: layouts(INNER, '@uichild(DemoHeadModel.name, "x") override main!: string;') }],
  ["panel-class", "a class of panels.ts with no @panel", { [`${P}/src/ui/panels.ts`]: "export class DemoPanel {}" }],
  ["component-decorator", "a component out of components/", {
    [`${PART}.ts`]: component(),
    [`${P}/src/ui/views/view.component.ts`]: component({ body: `${HEAD} top!: string;` }).replace("class PartComponent", "class ViewComponent").replace("part.component.html", "view.component.html"),
    [`${P}/src/ui/views/view.component.html`]: "",
    [`${P}/src/ui/views/view.component.spec.ts`]: "",
    [`${P}/src/ui/views/README.md`]: "",
    [`${P}/src/ui/public-api.ts`]: `${GOOD[`${P}/src/ui/public-api.ts`]} export { ViewComponent } from "./views/view.component";`,
  }],
  ["unique-name", "a model of the application", { "src/shared/models/DemoRow.ts": row() }],
  ["component-spec", "a second component in one file", {
    [`${PART}.ts`]: `${component()} @Dynamic() @Component({ selector: "ngx-decaf-harness-demo-other", templateUrl: "./part.component.html" }) export class OtherComponent {}`,
    [`${P}/src/ui/public-api.ts`]: `${GOOD[`${P}/src/ui/public-api.ts`]} export { OtherComponent } from "./components/part/part.component";`,
  }],
  ["component-html", "an inline template", { [`${PART}.ts`]: component().replace('templateUrl: "./part.component.html"', 'template: ""') }],
  ["tailwind-source", "a commented line", { "src/frontend/src/tailwind.css": `/* @source "../../../${P}/src/ui/**/*.{html,ts}"; */` }],
  ["component-selector", "a const", { [`${PART}.ts`]: component().replace('selector: "ngx-decaf-harness-demo-part"', "selector: SELECTOR") }],
  ["server-tsconfig", "ui taken by include", { [`${P}/tsconfig.json`]: '{ "include": ["src/**/*.ts"] }' }],
];

/** Plugins that are right without having everything. */
const RIGHT: [string, Files][] = [
  ["everything in place", {}],
  ["a cast on what @uislot takes", {
    [`${P}/src/ui/layout/WideModel.ts`]: `${SCREEN_DATA} @uilayout("ngx-decaf-section", 1) @model() export class WideModel extends DemoLayoutModel { @uislot(DemoHeadModel as any) override top!: string; }`,
  }],
  ["ui left out by include", { [`${P}/tsconfig.json`]: '{ "include": ["src/index.ts", "src/shared", "src/backend"] }' }],
  ["ui left out by a glob", { [`${P}/tsconfig.json`]: '{ "include": ["src"], "exclude": ["src/ui/**/*.ts"] }' }],
  ["a backend model closed by a call", {
    [BACKEND]: row("@required()", ""),
    [`${P}/src/backend/bundle.ts`]: 'import { expose } from "@decaf-ts/for-nest"; import { DemoRow } from "./models/DemoRow"; expose("never")(DemoRow);',
  }],
  ["no texts of its own", { [`${P}/src/ui/i18n/en.json`]: undefined, [`${P}/src/ui/i18n/pt.json`]: undefined }],
  ["a reference plugin, not wired", {
    [`${P}/package.json`]: manifest({ decaf: { plugin: { id: "demo", reference: true } } }),
    "src/frontend/tsconfig.json": "{}",
    "src/frontend/tsconfig.spec.json": "{}",
    "src/frontend/src/app/plugins/tsconfig.browser-app.json": "{}",
    "src/frontend/src/tailwind.css": "",
  }],
  ["the core, the base with no plugin.ts", { ...moved("core"), "plugins/core/src/ui/plugin.ts": undefined }],
  ["a server only plugin", Object.fromEntries(Object.keys(GOOD).filter((file) => file.includes("/src/ui/") || file.endsWith("AGENTS.md")).map((file) => [file, undefined]))],
  ["a child that gives another component to a position", {
    [`${P}/src/ui/layout/WideModel.ts`]: `${SCREEN_DATA} @uilayout("ngx-decaf-section", 1) @model() export class WideModel extends DemoLayoutModel { @uislot(OtherComponent) override main!: string; @uislot(DemoHeadModel) override top!: string; }`,
  }],
  ["decorators only in a text, as the generator of plugins writes them", {
    [`${P}/src/backend/scaffold.ts`]: 'export const code = `@table("x") @uielement("y") export class Any {}`;',
  }],
];

describe("the structure of a plugin", () => {
  it("every plugin of the folder follows the rules, but for the pending ones", () => {
    const files = readRepository(resolve(__dirname, "../../.."));
    expect(compare(checkPlugins(files), PENDING).join("\n\n")).toBe("");
  });

  it.each(RIGHT)("accepts %s", (_name, change) => {
    expect(problemsOf(change)).toEqual([]);
  });

  it.each(BROKEN)("%s refuses: %s", (rule, _name, change) => {
    const problems = problemsOf(change);
    expect(problems.map((problem) => problem.rule)).toEqual(problems.map(() => rule));
    expect(problems.length).toBeGreaterThan(0);
    for (const { plugin, file, line, fix } of problems) {
      expect([plugin, file, fix].every(Boolean)).toBe(true);
      expect(line).toBeGreaterThan(0);
    }
  });

  it("asks for a literal when the selector is in a const", () => {
    const [problem] = problemsOf({ [`${PART}.ts`]: component().replace('selector: "ngx-decaf-harness-demo-part"', "selector: SELECTOR") });
    expect(problem?.fix).toContain("write the selector as a literal");
  });

  it("names the right entry when the root one is imported", () => {
    const fixOf = (side: string): string | undefined => problemsOf({ [`${P}/src/${side}`]: 'export * from "@decaf-ts/harness-git";' })[0]?.fix;
    expect(fixOf("shared/contracts.ts")).toContain("@decaf-ts/harness-git/shared");
    expect(fixOf("ui/shell.ts")).toContain("@decaf-ts/harness-git/ui");
  });

  it("has a proof for every rule", () => {
    expect([...new Set(BROKEN.map(([rule]) => rule))].sort()).toEqual(Object.keys(RULES).sort());
  });

  it("says the plugin, the file, the line, the rule and what to do", () => {
    const problems = problemsOf({ [LAYOUT]: layouts('\n@uislot(PartComponent)\n@uilayoutprop("full") left!: string;') });
    const line = layouts("").split("\n").findIndex((text) => text.includes("class DemoHeadModel")) + 3;
    expect(compare(problems, {})).toEqual([
      `demo: layout-width (${RULES["layout-width"]})\n  ${LAYOUT}:${line} DemoHeadModel: left: the width goes in the options of @uislot: { layout: n }`,
    ]);
  });

  it("refuses a new problem, one that was solved and a plugin left in the table with nothing pending", () => {
    const problems = problemsOf({ [`${P}/README.md`]: undefined });
    expect(compare(problems, { demo: { readme: ["README.md"] } })).toEqual([]);
    expect(compare(problems, {})).toHaveLength(1);
    // A new problem does not hide behind an old one that was solved.
    expect(compare(problems, { demo: { readme: ["OLD.md"] } })).toHaveLength(2);
    expect(compare(problems, { demo: { readme: ["README.md", "OLD.md"] } })).toEqual(["demo: readme is right now, take it out of the table\n  OLD.md"]);
    expect(compare([], { demo: { readme: ["README.md"] } })).toEqual(["demo: readme is right now, take it out of the table\n  README.md"]);
    expect(compare([], { demo: { readme: [] } })).toHaveLength(1);
    expect(compare([], { demo: {} })).toEqual(["demo: nothing pending, take it out of the table"]);
  });
});
