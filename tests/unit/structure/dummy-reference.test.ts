/**
 * @module harness/tests/unit/structure/dummy-reference.test
 * @description `plugins/dummy` stays the plugin to copy: both forms of the settings page, one set of models, and screens made only
 * of settings and library components.
 */
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { settingsScreenProblems, settingsScreens } from "./settings-screen-rules";
import { describe, it, expect } from "vitest";

const DUMMY = resolve(__dirname, "../../../plugins/dummy");
const read = (file: string): string => readFileSync(join(DUMMY, file), "utf8");
const list = (folder: string): string[] =>
  readdirSync(join(DUMMY, folder), { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`);

const components = readdirSync(join(DUMMY, "src/ui/components"));

/** Each rule broken in a copy of the plugin: file, text to find, text in its place. */
const BROKEN: Array<[what: string, file: string, find: string, put: string]> = [
  ["a hand-made flex row", "components/notes/notes.component.html", "<form novalidate", '<div class="flex gap-2"></div><form novalidate'],
  ["style=", "components/notes/notes.component.html", "<form novalidate", '<form style="margin: 4px" novalidate'],
  ["a control of another kit", "components/notes/notes.component.html", "<form novalidate", "<ion-toggle /><form novalidate"],
  ["a surface of its own from a token", "components/ping-card/theme.ts", '"m-0 ', '"bg-[var(--x)] m-0 '],
  ["a rule in the style sheet", "components/notes/notes.component.scss", "display: block;", "display: block; margin: 8px;"],
  ["a grid in a theme", "components/ping-card/theme.ts", '"m-0 ', '"grid grid-cols-4 m-0 '],
  ["a second definition of the settings", "components/notes/notes.component.ts", "@Dynamic()", "interface NotesSettings { a: string }\n@Dynamic()"],
  ["an import of the server side", "components/notes/notes.component.ts", "import {", 'import { X } from "../../../backend/notes.service";\nimport {'],
  ["the toast", "components/notes/notes.component.ts", "@Dynamic()", "getNgxToast();\n@Dynamic()"],
  ["the save queue", "handlers/notes.handler.ts", "export class", "inject(DcfHarnessSettingsSaveQueueService);\nexport class"],
  ["a handler of another base", "handlers/notes.handler.ts", "extends HarnessSettingsHandler<", "extends NgxEventHandler<"],
  ["a component that saves by itself", "components/notes/notes.component.ts", "@Dynamic()", 'import { DUMMY_NOTES_TRANSPORT } from "../../transport/notes.transport";\n@Dynamic()'],
  ["an alert of the library", "components/notes/notes.component.html", "<form novalidate", '<ngx-decaf-alert color="danger" /><form novalidate'],
  ["the alert of the page in a card", "components/notes/notes.component.html", "<form novalidate", "<ngx-decaf-harness-settings-failure /><form novalidate"],
  ["a class in the component", "components/guest/guest.component.ts", "cardsClass = harnessSettingsCardsClass", 'cardsClass = "flex gap-6"'],
];

describe("the dummy plugin, the reference to copy", () => {
  it("is a reference, and has both forms of the settings page: the model and the layout", () => {
    expect(JSON.parse(read("package.json")).decaf.plugin).toMatchObject({ reference: true, settings: { id: "dummy.settings" } });
    const plugin = read("src/ui/plugin.ts");
    expect(plugin).toContain("export class DummyPlugin extends HarnessPlugin {");
    expect(plugin).toContain("override readonly settings = DummySettings;");
    expect(plugin).toMatch(/override readonly layout = \(\) => import\("\.\/layout\/DummyLayoutModel"\)/);
    expect(plugin).toContain("To keep form A");
    expect(plugin).toContain("To keep form B");
  });

  it("draws form B as General does: a layout, the tabs of the core, one card for each group", () => {
    const layout = read("src/ui/layout/DummyLayoutModel.ts");
    expect(layout).toContain("export class DummyLayoutModel extends HarnessLayoutModel {");
    expect(layout).toContain("static readonly ownCard = true;");
    // Drawn while the plugin is off too. The row that turns it on is of the application: no file of the plugin has it.
    expect(layout).toContain("static readonly drawnWhileOff = true;");
    expect(list("src/ui").filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts") && /name="enabled"|settings\.active|enabled!/.test(read(file)))).toEqual([]);
    expect(read("src/shared/models/DummySettings.ts")).not.toMatch(/\benabled\b/);
    expect(layout).toContain("@uislot(DcfHarnessSettingsTabsComponent, {");
    // The card of another plugin comes by its slot: the page names no plugin.
    expect(read("src/ui/slots.ts")).toContain('"settings.dummy.card"');
    expect(read("src/ui/plugin.ts")).toContain("registerPanelSlots(DUMMY_SLOTS)");
  });

  it("has a field of each kind in the settings, each drawn by the settings item", () => {
    const settings = read("src/shared/models/DummySettings.ts");
    expect(settings).toMatch(/@table\(DUMMY_SETTINGS_TABLE\)[\s\S]*export class DummySettings extends Model \{/);
    for (const kind of ['type: "text"', 'type: "number"', 'type: "select"', "switcher: true"]) expect(settings).toContain(kind);
    const tags = [...settings.matchAll(/@uielement\("([^"]+)"/g)].map(([, tag]) => tag);
    expect(tags.length).toBeGreaterThan(4);
    expect(new Set(tags)).toEqual(new Set(["ngx-decaf-harness-settings-item"]));
  });

  it("keeps the records in their own table, and one class for each model", () => {
    expect(read("src/shared/models/DummyNote.ts")).toMatch(/@table\(DUMMY_NOTES_TABLE\)[\s\S]*export class DummyNote extends Model \{/);
    for (const model of ["DummySettings", "DummyNote"]) expect(read("src/backend/bundle.ts")).toContain(`expose("never")(${model});`);
    expect(list("src/ui/models")).toEqual(["src/ui/models/index.ts"]);
    expect(read("src/ui/models/index.ts")).not.toMatch(/\b(class|interface) \w+ \{|@\w+\(/);
    const around = list("src/ui").filter(
      (file) => /\.ts$/.test(file) && !/\.spec\.ts$|^src\/ui\/models\/index\.ts$/.test(file) && /from "[^"]*shared\/models/.test(read(file))
    );
    expect(around).toEqual([]);
  });

  it.each(components)("the component %s has its spec, README and names", (name) => {
    for (const file of ["component.ts", "component.html", "component.scss", "component.spec.ts"])
      expect([file, existsSync(join(DUMMY, `src/ui/components/${name}/${name}.${file}`))]).toEqual([file, true]);
    const pascal = name.replace(/(^|-)(\w)/g, (_all, _dash, letter: string) => letter.toUpperCase());
    const code = read(`src/ui/components/${name}/${name}.component.ts`);
    expect(code).toContain(`selector: "ngx-decaf-harness-dummy-${name}"`);
    expect(code).toContain(`export class DcfHarnessDummy${pascal}Component`);
    expect(read(`src/ui/components/${name}/README.md`)).toContain(`DcfHarnessDummy${pascal}Component`);
    expect(read("src/ui/public-api.ts")).toContain(`DcfHarnessDummy${pascal}Component`);
  });

  it("has screens made only of settings and library components, saved by handlers of the core", () => {
    const screens = settingsScreens(join(DUMMY, "src/ui"));
    for (const name of ["notes", "guest", "ping-card"]) expect(screens).toContain(`components/${name}/${name}.component.html`);
    for (const name of ["notes", "settings"]) expect(screens).toContain(`handlers/${name}.handler.ts`);
    expect(settingsScreenProblems(DUMMY)).toEqual([]);
  });

  it.each(BROKEN)("would refuse %s", (_what, file, find, put) => {
    const copy = mkdtempSync(join(tmpdir(), "dummy-broken-"));
    try {
      cpSync(join(DUMMY, "src"), join(copy, "src"), { recursive: true });
      cpSync(join(DUMMY, "package.json"), join(copy, "package.json"));
      const path = join(copy, "src/ui", file);
      const text = readFileSync(path, "utf8");
      expect(text).toContain(find);
      writeFileSync(path, text.replace(find, put));
      expect(settingsScreenProblems(copy).map((problem) => problem.split(":")[0])).toContain(file);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("has the same texts in both languages", () => {
    const keys = (value: unknown, at = ""): string[] =>
      typeof value === "object" && value ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${at}.${key}`)) : [at];
    const [en, pt] = ["en", "pt"].map((language) => keys(JSON.parse(read(`src/ui/i18n/${language}.json`))).sort());
    expect(en).toEqual(pt);
    expect(en.length).toBeGreaterThan(30);
  });
});
