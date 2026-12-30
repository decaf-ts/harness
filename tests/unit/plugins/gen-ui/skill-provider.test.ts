import "reflect-metadata";
import { join } from "node:path";
import { BaseError } from "@decaf-ts/db-decorators";
import {
  GENUI_SKILL_RANK,
  GenuiSkillProvider,
} from "../../../../plugins/gen-ui/src/backend/skill/GenuiSkillProvider";
import { GenuiError } from "../../../../plugins/gen-ui/src/shared/errors";
import { describe, expect, it } from "vitest";

const pluginDirectory = join(process.cwd(), "plugins", "gen-ui");

describe("genui skill provider", () => {
  it("discovers the bundled genui skill with the bundled rank", async () => {
    const provider = new GenuiSkillProvider(pluginDirectory);
    const catalog = await provider.discover();

    expect(catalog).toHaveLength(1);
    const skill = catalog[0];
    expect(skill.name).toBe("genui");
    expect(skill.rank).toBe(GENUI_SKILL_RANK);
    expect(skill.rank).toBe(50);
    expect(skill.source).toBe("custom");
    expect(typeof skill.description).toBe("string");
    expect(skill.description).toContain("decaf-ui");
    expect(skill.description).toContain("interactive");
  });

  it("loads the audited SKILL.md body without the frontmatter", async () => {
    const provider = new GenuiSkillProvider(pluginDirectory);
    const skill = await provider.load("genui");

    expect(skill).toBeDefined();
    expect(skill?.name).toBe("genui");
    expect(skill?.rank).toBe(GENUI_SKILL_RANK);
    expect(skill?.content).toContain("# GenUI");
    expect(skill?.content).toContain("decaf-ui");
    expect(skill?.content.startsWith("---")).toBe(false);
  });

  it("C15 the genui skill teaches decaf-ui and validate_decaf_ui with no legacy names", async () => {
    const provider = new GenuiSkillProvider(pluginDirectory);
    const catalog = await provider.discover();
    const skill = await provider.load("genui");

    expect(catalog[0].description).toContain("decaf-ui");
    expect(skill?.content).toContain("decaf-ui");
    expect(skill?.content).toContain("validate_decaf_ui");
    expect(skill?.content).not.toContain("dsh-ui");
    expect(skill?.content).not.toContain("validate_dsh_ui");
    expect(catalog[0].description).not.toContain("dsh-ui");
    expect(catalog[0].description).not.toContain("validate_dsh_ui");
  });

  it("returns undefined for any other skill name", async () => {
    const provider = new GenuiSkillProvider(pluginDirectory);
    await expect(provider.load("not-genui")).resolves.toBeUndefined();
  });

  it("raises a decaf error when the bundled SKILL.md is missing", async () => {
    const provider = new GenuiSkillProvider(join(process.cwd(), "tests", "unit", "plugins", "gen-ui", "__missing__"));

    let failure: unknown;
    try {
      await provider.discover();
    } catch (error: unknown) {
      failure = error;
    }

    expect(failure).toBeInstanceOf(BaseError);
    expect(failure).toBeInstanceOf(GenuiError);
    expect((failure as Error).message).toContain("[GenuiSkillError]");
    expect(provider.skillPath()).toBe(
      join(process.cwd(), "tests", "unit", "plugins", "gen-ui", "__missing__", "skills", "genui", "SKILL.md")
    );
  });
});
