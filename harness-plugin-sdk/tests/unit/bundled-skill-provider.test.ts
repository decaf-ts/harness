/**
 * @module harness-plugin-sdk/tests/unit/bundled-skill-provider.test
 * @summary Unit coverage for the bundled-skill provider exposed by the harness
 * SDK root: the root export is the local `../../src/skills` implementation and
 * an end-to-end discover/load pass over a temporary directory containing a
 * `SKILL.md`.
 */

import { afterEach, describe, expect } from "vitest";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  BundledSkillProvider as LocalBundledSkillProvider,
  createBundledSkillProvider as createLocalBundledSkillProvider,
} from "../../src/skills";
import {
  BundledSkillProvider,
  createBundledSkillProvider,
} from "../../src/index";

const SKILL_MARKDOWN = `---
name: demo-skill
description: Demonstrates a bundled skill.
---

# Demo Skill

Body content for the demo skill.
`;

describe("bundled skill provider exports", () => {
  it("re-exports the local skills implementation from the SDK root", () => {
    expect(BundledSkillProvider).toBe(LocalBundledSkillProvider);
    expect(createBundledSkillProvider).toBe(createLocalBundledSkillProvider);
    expect(typeof createBundledSkillProvider).toBe("function");
    expect(
      createBundledSkillProvider({ name: "harness-demo", root: __dirname })
    ).toBeInstanceOf(LocalBundledSkillProvider);
  });
});

describe("BundledSkillProvider discover/load through the harness surface", () => {
  let root: string | undefined;

  afterEach(async () => {
    if (root) {
      await rm(root, { recursive: true, force: true });
      root = undefined;
    }
  });

  it("discovers and loads a bundled SKILL.md from a temporary root", async () => {
    root = await mkdtemp(join(tmpdir(), "harness-sdk-skill-"));
    const skillDir = join(root, "demo-skill");
    await mkdir(skillDir, { recursive: true });
    const skillPath = join(skillDir, "SKILL.md");
    await writeFile(skillPath, SKILL_MARKDOWN, "utf8");

    const provider = createBundledSkillProvider({
      name: "harness-demo",
      root,
    });

    expect(provider.name).toBe("harness-demo");
    expect(provider.layers).toEqual(["custom"]);

    const candidates = await provider.discover();
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      name: "demo-skill",
      description: "Demonstrates a bundled skill.",
      source: "custom",
      path: skillPath,
      rank: 250,
    });

    const loaded = await provider.load("demo-skill");
    expect(loaded).toBeDefined();
    expect(loaded?.name).toBe("demo-skill");
    expect(loaded?.path).toBe(skillPath);
    expect(loaded?.content).toContain("# Demo Skill");
    expect(loaded?.content).toContain("Body content for the demo skill.");
    expect(loaded?.content).not.toContain("---");
    expect(await provider.load("missing-skill")).toBeUndefined();
  });

  it("cleans up its temporary root", async () => {
    const created = await mkdtemp(join(tmpdir(), "harness-sdk-skill-"));
    const skillDir = join(created, "cleanup-skill");
    await mkdir(skillDir, { recursive: true });
    await writeFile(join(skillDir, "SKILL.md"), SKILL_MARKDOWN, "utf8");

    const provider = createBundledSkillProvider({ name: "cleanup", root: created });
    expect(await provider.discover()).toHaveLength(1);

    await rm(created, { recursive: true, force: true });
    expect(existsSync(created)).toBe(false);
  });
});
