import "reflect-metadata";
import { access, readdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { BundledSkillProvider } from "@decaf-ts/harness-plugin-sdk/skills";
import { SKILL_NAME_PATTERN } from "../../../src/backend/core/skills/SkillRegistryService";
import { describe, it, expect } from "vitest";

const skillsRoot = join(
  process.cwd(),
  "plugins",
  "creator",
  "skills",
  "creator"
);

const CREATOR_SKILLS = [
  "creator-mode",
  "harness-plugin-publish",
  "harness-provider",
  "harness-theme",
  "harness-ui-contrib",
] as const;

const REMOVED_SKILL = "harness-plugin-creator";

async function realSkillDirectories(): Promise<string[]> {
  const names: string[] = [];
  for (const entry of await readdir(skillsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      await access(join(skillsRoot, entry.name, "SKILL.md"));
    } catch {
      continue;
    }
    names.push(entry.name);
  }
  return names.sort();
}

describe("bundled creator skills in the creator plugin skills root", () => {
  const provider = new BundledSkillProvider({
    name: "base-creator-skills",
    root: skillsRoot,
  });

  it("discovers exactly the five creator skills among the real directories", async () => {
    const candidates = await provider.discover();
    const expected = [...CREATOR_SKILLS].sort();

    expect(candidates.map((candidate) => candidate.name).sort()).toEqual(
      expected
    );
    expect(await realSkillDirectories()).toEqual(expected);

    for (const candidate of candidates) {
      expect(candidate.path).toBeDefined();
      expect(basename(dirname(candidate.path as string))).toBe(candidate.name);
    }
  });

  it("loads each creator skill with a matching kebab-case name, description and content", async () => {
    for (const name of CREATOR_SKILLS) {
      const loaded = await provider.load(name);

      expect(loaded).toBeDefined();
      expect(loaded?.name).toBe(name);
      expect(SKILL_NAME_PATTERN.test(String(loaded?.name))).toBe(true);
      expect(loaded?.description.trim().length).toBeGreaterThan(0);
      expect(loaded?.content.trim().length).toBeGreaterThan(0);
    }
  });

  it("no longer discovers the former harness-plugin-creator skill", async () => {
    const names = (await provider.discover()).map(
      (candidate) => candidate.name
    );

    expect(names).not.toContain(REMOVED_SKILL);
    await expect(provider.load(REMOVED_SKILL)).resolves.toBeUndefined();
  });
});
