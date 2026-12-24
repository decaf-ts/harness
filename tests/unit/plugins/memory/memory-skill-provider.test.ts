import "reflect-metadata";
import { MemoryValidationError } from "../../../../plugins/memory/src/errors";
import {
  MEMORY_SKILL_PROVIDER_NAME,
  MemorySkillProvider,
} from "../../../../plugins/memory/src/skill/MemorySkillProvider";
import { SkillRegistryService } from "../../../../src/backend/core/skills/SkillRegistryService";
import { bootMemoryUnit, type MemoryUnit } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const ALPHA = "# Alpha skill\n\nalpha body line";
const BETA = "# Beta skill\n\nbeta body line";

describe("MemorySkillProvider", () => {
  let unit: MemoryUnit;
  let provider: MemorySkillProvider;

  beforeEach(async () => {
    unit = await bootMemoryUnit("memory-skill-provider");
    await unit.memory.saveSkill("alpha-skill", ALPHA, "project");
    await unit.memory.saveSkill("beta-skill", BETA, "cross-session");
    provider = new MemorySkillProvider(unit.memory);
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("catalogues project and cross-session skill rows with layer sources and ranks", async () => {
    expect(provider.name).toBe(MEMORY_SKILL_PROVIDER_NAME);
    expect(provider.layers).toEqual(["project", "user"]);

    const catalog = await provider.discover();
    expect(catalog.map((entry) => entry.name)).toEqual([
      "alpha-skill",
      "beta-skill",
    ]);
    const alpha = catalog.find((entry) => entry.name === "alpha-skill");
    const beta = catalog.find((entry) => entry.name === "beta-skill");
    expect(alpha).toMatchObject({
      source: "project",
      description: "alpha body line",
      path: "memory://project/alpha-skill",
      rank: 100,
    });
    expect(beta).toMatchObject({
      source: "user",
      description: "beta body line",
      path: "memory://cross-session/beta-skill",
      rank: 300,
    });
  });

  it("loads a skill by name from the correct layer", async () => {
    await expect(provider.load("alpha-skill")).resolves.toMatchObject({
      name: "alpha-skill",
      content: ALPHA,
      source: "project",
      path: "memory://project/alpha-skill",
    });
    await expect(provider.load("beta-skill")).resolves.toMatchObject({
      name: "beta-skill",
      content: BETA,
      source: "user",
      path: "memory://cross-session/beta-skill",
    });
    await expect(provider.load("missing-skill")).resolves.toBeUndefined();
    await expect(provider.load("Not Kebab")).rejects.toBeInstanceOf(
      MemoryValidationError
    );
  });

  it("writes SkillRegistryService.save() through to memory without auto-adopting another layer", async () => {
    const skills = new SkillRegistryService();
    const dispose = skills.registerProvider(provider);

    try {
      const before = await provider.discover();
      expect(before.map((entry) => entry.name)).not.toContain("gamma-skill");

      await skills.save(
        "gamma-skill",
        "# Gamma skill\n\ngamma body line",
        "project"
      );

      const projectSkills = await unit.memory.skillEntries("project");
      expect(projectSkills.map((record) => record.name)).toContain(
        "gamma-skill"
      );
      const gamma = projectSkills.find((record) => record.name === "gamma-skill");
      expect(gamma?.kind).toBe("skill");
      expect(gamma?.layer).toBe("project");
      expect(gamma?.content).toContain("gamma body line");

      const crossSkills = await unit.memory.skillEntries("cross-session");
      expect(crossSkills.map((record) => record.name)).toEqual(["beta-skill"]);

      const after = await provider.discover();
      expect(after.map((entry) => entry.name)).toContain("gamma-skill");
      await expect(provider.load("gamma-skill")).resolves.toMatchObject({
        source: "project",
      });
    } finally {
      dispose();
    }
  });

  it("maps the registry user layer to cross-session memory", async () => {
    const skills = new SkillRegistryService();
    const dispose = skills.registerProvider(provider);

    try {
      await skills.save(
        "user-skill",
        "# User skill\n\nuser body line",
        "user"
      );

      const crossSkills = await unit.memory.skillEntries("cross-session");
      expect(crossSkills.map((record) => record.name)).toContain("user-skill");
      await expect(provider.load("user-skill")).resolves.toMatchObject({
        source: "user",
        path: "memory://cross-session/user-skill",
      });
    } finally {
      dispose();
    }
  });
});
