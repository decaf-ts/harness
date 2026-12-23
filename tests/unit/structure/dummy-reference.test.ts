/**
 * @module harness/tests/unit/structure/dummy-reference.test
 * @description `plugins/dummy` stays the plugin to copy: both forms of the settings page, one set of models, and screens made only
 * of settings and library components.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const DUMMY = resolve(__dirname, "../../../plugins/dummy");
const read = (file: string): string => readFileSync(join(DUMMY, file), "utf8");
const list = (folder: string): string[] =>
  readdirSync(join(DUMMY, folder), { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`);

const ui = list("src/ui").filter((file) => /\.(ts|html|scss)$/.test(file) && !file.endsWith(".spec.ts"));
const components = readdirSync(join(DUMMY, "src/ui/components"));

const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary|secondary|success|warning|error|danger|white|black";
/** What no screen of the reference has, with a line that has it. */
const FORBIDDEN: Record<string, [pattern: RegExp, example: string]> = {
  "a control of its own": [/<(input|button|select|textarea|table|dialog)\b|role="(switch|checkbox|dialog|combobox)"/, '<button role="switch">'],
  "a switch outside the model": [/ngx-decaf-checkbox|DcfCheckboxComponent/, '<ngx-decaf-checkbox [switcher]="true" />'],
  "a card that is not the one of the settings": [/ngx-decaf-card["\s>]|DcfCardComponent|\bdcf-card\b|\bshadow-/, '<ngx-decaf-card class="x">'],
  "an empty state that is not the one of the settings": [/ngx-decaf-empty-state|DcfEmptyStateComponent/, "<ngx-decaf-empty-state />"],
  "the confirmation of the library": [/presentModal(Confirm|Alert)|window\.confirm/, "presentModalConfirm({})"],
  "a literal colour": [/#[0-9a-fA-F]{3,8}\b(?=[\s;"'\]])|\b(rgb|hsl|oklch|oklab)a?\(/, "color: #fff;"],
  "a palette colour": [new RegExp(`\\b(bg|text|border|fill|stroke|ring|outline|divide|from|to)-(${PALETTE})(-\\d+)?\\b`), "text-gray-500"],
  "a radius of its own": [/\brounded(-|\b)|border-radius/, "rounded-[7px]"],
};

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
    const around = ui.filter((file) => file !== "src/ui/models/index.ts" && /from "[^"]*shared\/models/.test(read(file)));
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

  it.each(Object.entries(FORBIDDEN))("has no screen with %s", (_what, [pattern, example]) => {
    expect(example).toMatch(pattern);
    expect(ui.length).toBeGreaterThan(20);
    expect(ui.filter((file) => pattern.test(read(file)))).toEqual([]);
  });

  it("asks before a delete in the modal of the harness", () => {
    expect(read("src/ui/components/delete-dialog/delete-dialog.component.html")).toContain("<ngx-decaf-harness-modal\n");
    expect(read("src/ui/components/notes/notes.component.html")).toContain("<ngx-decaf-harness-dummy-delete-dialog\n");
  });

  it("has the same texts in both languages", () => {
    const keys = (value: unknown, at = ""): string[] =>
      typeof value === "object" && value ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${at}.${key}`)) : [at];
    const [en, pt] = ["en", "pt"].map((language) => keys(JSON.parse(read(`src/ui/i18n/${language}.json`))).sort());
    expect(en).toEqual(pt);
    expect(en.length).toBeGreaterThan(30);
  });
});
