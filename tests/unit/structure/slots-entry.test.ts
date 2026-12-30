/**
 * Where the slots are: part of the core plugin, one entry, `@decaf-ts/harness-core/ui/slots`. Their behaviour is proven by the
 * specs beside them; what `shared/` and a layout may not do with the entry, by `plugin-structure`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const ENTRY = "@decaf-ts/harness-core/ui/slots";
const PATH = "plugins/core/src/ui/slots";
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");

const sources = ["src", "plugins", "tests"].flatMap((folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|html|json|cjs|mjs|js|css)$/.test(file) && !/(^|\/)(node_modules|dist|lib|\.angular)\//.test(file))
    .map((file) => `${folder}/${file}`),
);

/** The files of the repository an entry reaches by relative imports. */
function reached(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, from] of read(file).matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
    const next = `${relative(ROOT, resolve(ROOT, dirname(file), from!))}.ts`;
    if (existsSync(join(ROOT, next))) reached(next, seen);
  }
  return seen;
}

describe("the slots are part of the core plugin", () => {
  it("has no root folder nor alias of its own, and nothing imports them", () => {
    expect(existsSync(join(ROOT, "src/ui/slots"))).toBe(false);
    const configs = ["vitest.config.ts", "vitest.coverage.config.ts", "vitest.package-coverage.config.ts", "eslint.config.js", "src/frontend/angular.json"];
    const old = /@harness\/slots|(?<!plugins\/core\/)src\/ui\/slots\/|\.\.\/ui\/slots\//;
    const found = [...sources, ...configs].filter((file) => file !== "tests/unit/structure/slots-entry.test.ts" && old.test(read(file)));
    expect(found).toEqual([]);
  });

  it("exports from the entry every name the old one did", () => {
    const api = read(`${PATH}/public-api.ts`);
    const names = [...api.matchAll(/export (?:type )?\{([^}]*)\}/g)].flatMap(([, list]) =>
      list!.split(",").map((name) => name.replace(/^\s*type\s+/, "").trim()).filter(Boolean),
    );
    expect(names.sort()).toEqual(
      [
        "DcfHarnessSlotOutletComponent", "HarnessLayoutModel", "HarnessPageModel", "SLOT_REGISTRY", "SLOT_ROOT", "SLOT_SCOPE_ATTRIBUTE",
        "SLOT_THEME_ATTRIBUTE", "SlotComponent", "SlotElectContext", "SlotEntrySnapshot", "SlotKind", "SlotNodeSnapshot",
        "SlotRegistration", "SlotRegistry", "SlotScope", "SlotSelector", "SlotSpec", "SlotThemeScope", "UiSlotEntry", "UiSlotOptions",
        "getModelUiSlots", "normalizeSlotTheme", "slotThemeAttributes", "slotThemeScope", "slotThemeToken", "slotThemesMatch", "uislot",
      ].sort(),
    );
  });

  it("draws the six regions of the shell with the outlet of the entry", () => {
    const html = read("src/frontend/src/app/app.component.html");
    const outlets = [...html.matchAll(/<ngx-decaf-harness-slot-outlet [a-z]+ name="([^"]+)"/g)].map(([, name]) => name);
    expect(outlets).toEqual(["shell.top", "shell.actions", "shell.bottom", "shell.footer", "shell.right", "shell.absolute"]);
    expect(read("src/frontend/src/app/app.component.ts")).toContain(`import { SLOT_REGISTRY, DcfHarnessSlotOutletComponent } from "${ENTRY}";`);
  });

  it("is where every layout and page model takes its base and @uislot from", () => {
    const models = sources.filter((file) => /(\/ui\/layout\/\w+LayoutModel|\/app\/pages\/\w+\/\w+PageModel)\.ts$/.test(file));
    const plugins = new Set(models.filter((file) => file.startsWith("plugins/")).map((file) => file.split("/")[1]));
    expect([...plugins].sort()).toEqual(expect.arrayContaining(["commands", "dummy", "hooks", "providers", "skills", "voice"]));
    const from = models.flatMap((file) =>
      [...read(file).matchAll(/import \{[^}]*\b(?:HarnessLayoutModel|HarnessPageModel|uislot)\b[^}]*\} from ['"]([^'"]+)['"]/g)].map(([, entry]) => entry),
    );
    expect(from.length).toBeGreaterThanOrEqual(models.length);
    expect([...new Set(from)]).toEqual([ENTRY]);
  });

  it("brings no settings component into what the application reads at start", () => {
    const files = [...reached(`${PATH}/public-api.ts`)];
    expect(files).toContain("plugins/core/src/ui/components/slot-outlet/slot-outlet.component.ts");
    expect(files.filter((file) => file.includes("/components/settings/"))).toEqual([]);
  });

  it("keeps the light entries of the core light: common takes no settings component and the small entries import nothing of the core", () => {
    const entries = {
      common: "plugins/core/src/ui/common.ts",
      slots: `${PATH}/public-api.ts`,
      menu: "plugins/core/src/ui/components/menu/public-api.ts",
      markdown: "plugins/core/src/ui/components/markdown/public-api.ts",
    };
    for (const [name, entry] of Object.entries(entries)) {
      const files = [...reached(entry)].filter((file) => !/\.(spec|stories)\.ts$/.test(file));
      expect({ name, files: files.length > 1 }).toEqual({ name, files: true });
      expect({ name, core: files.filter((file) => /(?:from|import\()\s*["']@decaf-ts\/harness-core/.test(read(file).replace(/\/\*[\s\S]*?\*\//g, ""))) }).toEqual({ name, core: [] });
      if (name === "common") {
        expect(files.filter((file) => file.includes("/components/settings/"))).toEqual([]);
      }
    }
  });

  it.each([
    "AGENTS.md",
    "src/frontend/AGENTS.md",
    "src/backend/plugins/AGENTS.md",
    "plugins/core/AGENTS.md",
    "plugins/core/README.md",
    "workdocs/ai/skills/harness-plugin",
    "workdocs/ai/skills/harness-settings",
    "workdocs/ai/skills/harness-ui-components",
    "workdocs/architecture.md",
    "workdocs/plugin-development.md",
    "workdocs/ai/project/STRUCTURE.md",
    "workdocs/ai/project/CONVENTIONS.md",
  ])("is what %s names", (document) => {
    const files = document.endsWith(".md")
      ? [document]
      : readdirSync(join(ROOT, document), { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".md")).map((file) => `${document}/${file}`);
    const text = files.map(read).join("\n");
    expect({ entry: text.includes(ENTRY), path: text.includes(PATH) }).toEqual({ entry: true, path: true });
    expect(text).not.toMatch(/@harness\/slots|(?<![\w/])src\/ui\/slots(?!\.ts)/);
  });
});
