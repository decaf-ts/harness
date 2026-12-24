import "reflect-metadata";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MEMORY_CUSTOM_SKILL_PROVIDER_NAME,
  MemoryCustomSkillRootProvider,
} from "../../../../plugins/memory/src/backend/skill/MemoryCustomSkillRootProvider";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const FRONTMATTER_SKILL = [
  "---",
  "name: skill-one",
  "description: First skill from the custom root",
  "---",
  "",
  "# Skill One",
  "",
  "skill-one body line",
  "",
].join("\n");

const PLAIN_SKILL = [
  "# Skill Two",
  "",
  "skill-two body line",
  "",
].join("\n");

const ESCAPED_SKILL = [
  "---",
  "name: escaped-skill",
  "description: Should never be discovered",
  "---",
  "",
  "escaped body line",
  "",
].join("\n");

describe("MemoryCustomSkillRootProvider custom filesystem root", () => {
  let base: string;
  let root: string;
  let aliasRoot: string;
  let outside: string;
  let provider: MemoryCustomSkillRootProvider;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "harness-memory-custom-skill-"));
    root = join(base, "skills");
    aliasRoot = join(base, "skills-alias");
    outside = join(base, "outside");
    await mkdir(join(root, "skill-one"), { recursive: true });
    await mkdir(join(root, "skill-two"), { recursive: true });
    await mkdir(join(root, "escape-skill"), { recursive: true });
    await mkdir(outside, { recursive: true });
    await writeFile(join(root, "skill-one", "SKILL.md"), FRONTMATTER_SKILL, "utf8");
    await writeFile(join(root, "skill-two", "SKILL.md"), PLAIN_SKILL, "utf8");
    await writeFile(join(outside, "escaped.md"), ESCAPED_SKILL, "utf8");
    await symlink(join(outside, "escaped.md"), join(root, "escape-skill", "SKILL.md"));
    await symlink(root, aliasRoot);
    provider = new MemoryCustomSkillRootProvider({
      root,
      additionalRoots: [aliasRoot],
    });
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it("names itself as the custom provider and serves only the custom layer", () => {
    expect(provider.name).toBe(MEMORY_CUSTOM_SKILL_PROVIDER_NAME);
    expect(provider.layers).toEqual(["custom"]);
  });

  it("discovers real SKILL.md files and dedupes a symlinked alias root by realpath", async () => {
    const discovered = await provider.discover();
    const names = discovered.map((entry) => entry.name).sort();
    expect(names).toEqual(["skill-one", "skill-two"]);

    const resolvedRoot = await realpath(root);
    expect(await realpath(aliasRoot)).toBe(resolvedRoot);
    const paths = discovered.map((entry) => entry.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        await realpath(join(root, "skill-one", "SKILL.md")),
        await realpath(join(root, "skill-two", "SKILL.md")),
      ])
    );
    expect(new Set(paths).size).toBe(discovered.length);
    for (const path of paths) {
      expect(String(path).startsWith(resolvedRoot)).toBe(true);
    }
    for (const entry of discovered) {
      expect(entry.source).toBe("custom");
    }
  });

  it("loads a frontmatter skill and a plain skill with a derived description", async () => {
    await expect(provider.load("skill-one")).resolves.toMatchObject({
      name: "skill-one",
      description: "First skill from the custom root",
      source: "custom",
    });
    const loaded = await provider.load("skill-one");
    expect(loaded?.content).toContain("skill-one body line");
    expect(loaded?.content).not.toContain("description:");

    const plain = await provider.load("skill-two");
    expect(plain?.name).toBe("skill-two");
    expect(plain?.description).toBe("skill-two body line");
    expect(plain?.content).toContain("skill-two body line");
  });

  it("does not discover or load a skill whose SKILL.md symlinks outside the root", async () => {
    const names = (await provider.discover()).map((entry) => entry.name);
    expect(names).not.toContain("escaped-skill");
    expect(names).not.toContain("escape-skill");

    await expect(provider.load("escaped-skill")).resolves.toBeUndefined();
    await expect(provider.load("escape-skill")).resolves.toBeUndefined();
  });

  it("skips a configured root that does not exist", async () => {
    const otherRoot = join(base, "distinct-skills");
    await mkdir(join(otherRoot, "skill-three"), { recursive: true });
    await writeFile(
      join(otherRoot, "skill-three", "SKILL.md"),
      "# Skill Three\n\nskill-three body line\n",
      "utf8"
    );
    const withMissing = new MemoryCustomSkillRootProvider({
      root,
      additionalRoots: [join(base, "does-not-exist"), otherRoot],
    });
    const names = (await withMissing.discover()).map((entry) => entry.name).sort();
    expect(names).toEqual(["skill-one", "skill-three", "skill-two"]);
    await expect(withMissing.load("skill-three")).resolves.toMatchObject({
      content: expect.stringContaining("skill-three body line"),
    });
  });
});
