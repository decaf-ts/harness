import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PLUGIN_ICON, PLUGIN_ICONS } from "../../../src/shared/constants/plugin-icons";

const ROOT = resolve(__dirname, "../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");

describe("settings sections", () => {
  it("name their own icons and fall back to the icon of the plugin", () => {
    for (const [file, key] of [
      ["plugins/core/src/ui/plugin.ts", 'key: "shortcuts"'],
      ["plugins/usage/src/ui/plugin.ts", 'key: "usage"'],
      ["plugins/git/src/ui/plugin.ts", 'key: "worktrees"'],
      ["plugins/workspaces/src/ui/plugin.ts", 'key: "archived"'],
      ["plugins/workspaces/src/ui/plugin.ts", 'key: "checks"'],
    ]) {
      const source = read(file);
      const start = source.indexOf(key);
      expect(start, `${file} ${key}`).toBeGreaterThanOrEqual(0);
      const section = source.slice(start, source.indexOf("layout:", start));
      expect(section, `${file} ${key}`).toMatch(/icon:\s*"ti-[\w-]+"/);
    }
    expect(read("src/frontend/src/app/components/settings-menu/settings-menu.component.ts")).toContain(
      "pluginIcon(entry.plugin ?? entry.key)"
    );
    for (const id of ["git", "usage", "voice", "core", "commands", "hooks", "skills", "browser"]) {
      expect((PLUGIN_ICONS as Record<string, string>)[id], id).toBeTruthy();
      expect((PLUGIN_ICONS as Record<string, string>)[id], id).not.toBe(DEFAULT_PLUGIN_ICON);
    }
  });

  it("have the text shown while usage and git are off, in both languages", () => {
    for (const [plugin, file] of [
      ["usage", "plugins/usage/src/ui/i18n"],
      ["git", "plugins/git/src/ui/i18n"],
    ] as const) {
      for (const language of ["en", "pt"]) {
        const texts = JSON.parse(read(`${file}/${language}.json`)) as {
          settings?: { off?: { about?: Record<string, string> } };
        };
        expect(texts.settings?.off?.about?.[plugin]?.trim(), `${plugin} ${language}`).toBeTruthy();
      }
    }
  });
});
