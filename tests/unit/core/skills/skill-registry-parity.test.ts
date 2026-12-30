import "reflect-metadata";
import {
  SKILL_LAYER_RANK,
  SkillRegistryService,
  type SkillCandidate,
  type SkillContent,
  type SkillLayer,
  type SkillProvider,
} from "../../../../src/backend/core/skills/SkillRegistryService";
import { describe, it, expect } from "vitest";

function rankedProvider(
  name: string,
  source: SkillLayer,
  options: { rank?: number; description?: string } = {}
): SkillProvider {
  const candidate: SkillCandidate = {
    name: "shared-skill",
    description: options.description ?? `${name} description`,
    source,
    path: `/fake/${name}/SKILL.md`,
    ...(options.rank === undefined ? {} : { rank: options.rank }),
  };
  return {
    name,
    discover: async () => [candidate],
    load: async (requested: string): Promise<SkillContent | undefined> =>
      requested === candidate.name
        ? {
            name: candidate.name,
            description: candidate.description,
            source,
            path: candidate.path,
            invocation: { modelInvocable: true, userInvocable: true },
            content: "BODY",
          }
        : undefined,
  };
}

describe("SkillRegistryService precedence parity", () => {
  it("[C29] ranks bundled 50, project 100, workflow 150, project-agents 200, custom 300, user 400 and user-agents 500, with first registered winning ties", async () => {
    expect(SKILL_LAYER_RANK).toEqual({
      project: 100,
      "project-agents": 200,
      custom: 300,
      user: 400,
      "user-agents": 500,
    });

    const registry = new SkillRegistryService();
    const disposers = new Map<string, () => void>([
      [
        "user-agents",
        registry.registerProvider(rankedProvider("user-agents", "user-agents")),
      ],
      ["user", registry.registerProvider(rankedProvider("user", "user"))],
      ["custom", registry.registerProvider(rankedProvider("custom", "custom"))],
      [
        "project-agents",
        registry.registerProvider(
          rankedProvider("project-agents", "project-agents")
        ),
      ],
      [
        "workflow",
        registry.registerProvider(
          rankedProvider("workflow", "custom", { rank: 150 })
        ),
      ],
      ["project", registry.registerProvider(rankedProvider("project", "project"))],
      [
        "bundled",
        registry.registerProvider(rankedProvider("bundled", "custom", { rank: 50 })),
      ],
    ]);

    // Dispose in rank order and check each next source wins.
    const expectedOrder = [
      "bundled",
      "project",
      "workflow",
      "project-agents",
      "custom",
      "user",
      "user-agents",
    ];
    for (const winner of expectedOrder) {
      const current = await registry.snapshot();
      expect(current.skills[0].path).toBe(`/fake/${winner}/SKILL.md`);
      disposers.get(winner)!();
    }
    expect((await registry.snapshot()).skills).toEqual([]);

    // Equal ranks keep the provider registered first.
    const tie = new SkillRegistryService();
    const firstDispose = tie.registerProvider(rankedProvider("first", "custom"));
    const secondDispose = tie.registerProvider(rankedProvider("second", "custom"));
    expect((await tie.snapshot()).skills[0].path).toBe("/fake/first/SKILL.md");
    firstDispose();
    expect((await tie.snapshot()).skills[0].path).toBe("/fake/second/SKILL.md");
    secondDispose();
  });
});
