import "@angular/compiler";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  GENUI_FENCE_LANGUAGE,
  GENUI_FENCE_LANGUAGES,
  isGenuiFenceLanguage,
  normalizeFenceLanguage,
} from "../../../../plugins/gen-ui/src/shared/fence-language";
import {
  GENUI_FENCE_LANGUAGE as UI_GENUI_FENCE_LANGUAGE,
  GENUI_FENCE_LANGUAGES as UI_GENUI_FENCE_LANGUAGES,
} from "../../../../plugins/gen-ui/src/ui/helpers/fence";
import { EN } from "../../../../plugins/gen-ui/src/shared/genui/i18n/en";
import { ZH } from "../../../../plugins/gen-ui/src/shared/genui/i18n/zh";
import { P9V_ROWS } from "../../../integration/server/fixtures/p9v-plug-rows";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function read(relative: string): string {
  return readFileSync(resolve(ROOT, relative), "utf8");
}

const SHIPPED_SOURCE_AND_COPY = [
  "plugins/gen-ui/src/backend/bundle.ts",
  "plugins/gen-ui/src/backend/fences/feedback.ts",
  "plugins/gen-ui/src/backend/prompts.ts",
  "plugins/gen-ui/src/backend/skill/GenuiSkillProvider.ts",
  "plugins/gen-ui/skills/genui/SKILL.md",
  "plugins/gen-ui/src/shared/config.ts",
  "plugins/gen-ui/src/shared/fence-repair.ts",
  "plugins/gen-ui/src/shared/fence-resolve.ts",
  "plugins/gen-ui/src/shared/genui/guard/constants.ts",
  "plugins/gen-ui/src/shared/genui/guard/interfaces.ts",
  "plugins/gen-ui/src/shared/genui/guard/fields.ts",
  "plugins/gen-ui/src/shared/genui/guard/echart.ts",
  "plugins/gen-ui/src/shared/genui/guard/repair-computed.ts",
  "plugins/gen-ui/src/shared/genui/guard/repair-parts.ts",
  "plugins/gen-ui/src/shared/genui/guard/repair-node.ts",
  "plugins/gen-ui/src/shared/genui/guard/count.ts",
  "plugins/gen-ui/src/shared/genui/guard/validate-node.ts",
  "plugins/gen-ui/src/shared/genui/guard/validate.ts",
  "plugins/gen-ui/src/shared/genui/guard/process.ts",
  "plugins/gen-ui/src/shared/genui/i18n/en.ts",
  "plugins/gen-ui/src/shared/genui/i18n/zh.ts",
  "plugins/gen-ui/src/shared/genui/parse-partial.ts",
  "plugins/gen-ui/src/shared/genui/runtime/schema.ts",
  "plugins/gen-ui/src/shared/genui/spec.ts",
  "src/frontend/src/assets/i18n/en.json",
  "src/frontend/src/assets/i18n/pt.json",
  "plugins/extensions-marketplace/src/catalog.ts",
  "plugins/chat/src/ui/components/message/message.component.ts",
  "plugins/gen-ui/src/ui/public-api.ts",
];

const DOCUMENTATION_FILES = [
  "README.md",
  "AGENTS.md",
  "plugins/gen-ui/README.md",
  "plugins/gen-ui/AGENTS.md",
  "plugins/gen-ui/package.json",
  "plugins/gen-ui/workdocs/1-Header.md",
  "plugins/gen-ui/workdocs/4-Description.md",
  "plugins/gen-ui/workdocs/jsdocs.json",
  "workdocs/5-HowToUse.md",
  "workdocs/plugin-catalog.md",
  "workdocs/user-guide/storyboard.scenario.ts",
  "workdocs/ui-ux-proposal/mockups/extensions.html",
  "plugins/gen-ui/src/ui/README.md",
  "plugins/gen-ui/src/ui/components/fence/README.md",
];

describe("decaf-ui naming contract", () => {
  it("C3 fence vocabulary constants expose decaf-ui and the dsh-ui legacy alias on both sides", () => {
    expect(GENUI_FENCE_LANGUAGE).toBe("decaf-ui");
    expect([...GENUI_FENCE_LANGUAGES]).toEqual(["decaf-ui", "dsh-ui"]);
    expect(UI_GENUI_FENCE_LANGUAGE).toBe("decaf-ui");
    expect([...UI_GENUI_FENCE_LANGUAGES]).toEqual(["decaf-ui", "dsh-ui"]);
    expect(isGenuiFenceLanguage("decaf-ui")).toBe(true);
    expect(isGenuiFenceLanguage("dsh-ui")).toBe(true);
    expect(normalizeFenceLanguage("DSH-UI>")).toBe("decaf-ui");
  });

  it("C12 the p9v contribution fixture names validate_decaf_ui", () => {
    expect(P9V_ROWS).toHaveLength(115);
    const row = P9V_ROWS.find((entry) => entry.id === "PLUG-gen-ui-49");
    expect(row?.expect).toEqual([{ surface: "tool", id: "validate_decaf_ui" }]);
    expect(row?.name).toBe("validate_decaf_ui");
    expect(read("tests/integration/server/fixtures/p9v-plug-rows.ts")).toContain(
      "PLUG-gen-ui-49"
    );
  });

  it("C16 GenUI i18n dictionaries name decaf-ui and carry no legacy labels", () => {
    const enValues = Object.values(EN) as string[];
    const zhValues = Object.values(ZH) as string[];
    expect(Object.keys(ZH).sort()).toEqual(Object.keys(EN).sort());
    for (const values of [enValues, zhValues]) {
      expect(values.some((value) => value.includes("dsh-ui"))).toBe(false);
      expect(values.filter((value) => value.includes("decaf-ui"))).toHaveLength(20);
    }
  });

  it("C17 frontend plugin descriptions and marketplace catalog name decaf-ui", () => {
    for (const path of [
      "src/frontend/src/assets/i18n/en.json",
      "src/frontend/src/assets/i18n/pt.json",
    ]) {
      const parsed = JSON.parse(read(path)) as {
        harness: { plugins: { description: Record<string, string> } };
      };
      const description = parsed.harness.plugins.description["gen-ui"];
      expect(description).toContain("decaf-ui");
      expect(description).not.toContain("dsh-ui");
    }
    const catalog = read("plugins/extensions-marketplace/src/catalog.ts");
    expect(catalog).toContain("```decaf-ui fence");
  });

  it("C19 shipped source, skill and copy files carry no legacy dsh names", () => {
    for (const path of SHIPPED_SOURCE_AND_COPY) {
      const content = read(path);
      expect(content.includes("dsh-ui")).toBe(false);
      expect(content.includes("validate_dsh_ui")).toBe(false);
    }
  });

  it("C20 PARITY.md records the decaf-ui and validate_decaf_ui rename", () => {
    const parity = read("PARITY.md");
    expect(parity).toContain("decaf-ui");
    expect(parity).toContain("validate_decaf_ui");
    expect(parity).toContain("dsh-ui");
    expect(parity).toContain("validate_dsh_ui");
  });

  it("C21 READMEs, workdocs and plugin docs name decaf-ui with no legacy names", () => {
    for (const path of DOCUMENTATION_FILES) {
      const content = read(path);
      expect(content).toContain("decaf-ui");
      expect(content.includes("dsh-ui")).toBe(false);
      expect(content.includes("validate_dsh_ui")).toBe(false);
    }
  });

  it("C22 STATE.md holds the fence and tool alias decisions", () => {
    const state = read("workdocs/ai/specs/STATE.md");
    const lineOf = (id: string) =>
      state.split("\n").find((line) => line.startsWith(`| ${id} |`)) ?? "";
    const fence = lineOf("AD-013");
    expect(fence).toContain("decaf-ui");
    expect(fence).toContain("dsh-ui");
    expect(fence).toContain("active");
    const tool = lineOf("AD-014");
    expect(tool).toContain("validate_decaf_ui");
    expect(tool).toContain("validate_dsh_ui");
    expect(tool).toContain("active");
  });
});
