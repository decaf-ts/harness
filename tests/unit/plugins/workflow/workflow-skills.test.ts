import "reflect-metadata";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  SKILL_NAME_PATTERN,
  SkillRegistryService,
  type SkillProvider,
} from "../../../../src/backend/core/skills/SkillRegistryService";
import { SkillFsProvider } from "../../../../src/backend/core/skills/SkillFsProvider";
import { BundledSkillProvider } from "@decaf-ts/harness-plugin-sdk";
import { removeDir, tempDir } from "../../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const skillsRoot = join(process.cwd(), "plugins", "workflow", "skills");

// The SDK provider declares `layers`/`source` as `string`, while the core
// registry narrows them to the `SkillLayer` union. The provider is structurally
// compatible at runtime (the registry normalises unknown layers to `custom`),
// so cast only at the registration boundary.
const asSkillProvider = (provider: BundledSkillProvider): SkillProvider =>
  provider as unknown as SkillProvider;

function skillContent(name: string, description: string, body: string): string {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;
}

describe("workflow bundled skill providers over the shipped plugin skills", () => {
  let skills: SkillRegistryService;
  let disposers: Array<() => void>;

  beforeEach(() => {
    skills = new SkillRegistryService();
    disposers = [
      skills.registerProvider(
        asSkillProvider(
          new BundledSkillProvider({
            name: "workflow-authored",
            root: join(skillsRoot, "authored"),
            rank: 150,
          })
        )
      ),
      skills.registerProvider(
        asSkillProvider(
          new BundledSkillProvider({
            name: "workflow-pstack",
            root: join(skillsRoot, "pstack", "skills"),
            rank: 200,
          })
        )
      ),
      skills.registerProvider(
        asSkillProvider(
          new BundledSkillProvider({
            name: "workflow-vendored",
            root: join(skillsRoot, "vendored"),
            rank: 250,
          })
        )
      ),
    ];
  });

  afterEach(() => {
    for (const dispose of disposers) dispose();
    disposers = [];
  });

  it("serves the authored, generated, and vendored trees through the merged catalog", async () => {
    const catalog = await skills.catalog();
    const names = catalog.map((skill) => skill.name);

    expect(SKILL_NAME_PATTERN.test("poteto-mode")).toBe(true);
    expect(names).toContain("poteto-mode");
    expect(names).toContain("decision-write");
    expect(names).not.toContain("retro");
    expect(names).not.toContain("make-bot-ui");
    await expect(
      stat(join(skillsRoot, "vendored", "retro"))
    ).rejects.toBeTruthy();
    await expect(
      stat(join(skillsRoot, "pstack", "skills", "make-bot-ui"))
    ).rejects.toBeTruthy();

    const authored = catalog.find(
      (skill) => skill.name === "decision-write"
    );
    expect(authored?.source).toBe("custom");
    expect(authored?.path).toContain(join("skills", "authored"));

    const pstack = catalog.find((skill) => skill.name === "poteto-mode");
    expect(pstack?.path).toContain(join("skills", "pstack", "skills"));

    const vendored = catalog.find((skill) => skill.name === "domain-modeling");
    expect(vendored?.path).toContain(join("skills", "vendored"));
  });

  it("loads the poteto-mode skill body from the generated tree", async () => {
    const loaded = await skills.load("poteto-mode");
    expect(loaded.source).toBe("custom");
    expect(loaded.content.trim().length).toBeGreaterThan(0);
    expect(loaded.content.length).toBeGreaterThan(200);
  });

  it("ships no name shared between the authored and generated trees", async () => {
    const authoredProvider = new BundledSkillProvider({
      name: "authored-probe",
      root: join(skillsRoot, "authored"),
      rank: 150,
    });
    const pstackProvider = new BundledSkillProvider({
      name: "pstack-probe",
      root: join(skillsRoot, "pstack", "skills"),
      rank: 200,
    });
    const authoredNames = new Set(
      (await authoredProvider.discover()).map((skill) => skill.name)
    );
    const shared = (await pstackProvider.discover())
      .map((skill) => skill.name)
      .filter((name) => authoredNames.has(name));

    expect(shared).toEqual([]);
  });
});

describe("workflow bundled skill precedence through the real registry", () => {
  let base: string;
  let skills: SkillRegistryService;
  let disposers: Array<() => void>;

  beforeEach(async () => {
    base = await tempDir("harness-workflow-skill-rank-");
    const authoredRoot = join(base, "authored");
    const pstackRoot = join(base, "pstack");
    await mkdir(join(authoredRoot, "shared-skill"), { recursive: true });
    await mkdir(join(pstackRoot, "shared-skill"), { recursive: true });
    await writeFile(
      join(authoredRoot, "shared-skill", "SKILL.md"),
      skillContent("shared-skill", "authored description", "authored body"),
      "utf8"
    );
    await writeFile(
      join(pstackRoot, "shared-skill", "SKILL.md"),
      skillContent("shared-skill", "pstack description", "pstack body"),
      "utf8"
    );
    skills = new SkillRegistryService();
    disposers = [
      skills.registerProvider(
        asSkillProvider(
          new BundledSkillProvider({
            name: "workflow-authored",
            root: authoredRoot,
            rank: 150,
          })
        )
      ),
      skills.registerProvider(
        asSkillProvider(
          new BundledSkillProvider({
            name: "workflow-pstack",
            root: pstackRoot,
            rank: 200,
          })
        )
      ),
    ];
  });

  afterEach(async () => {
    for (const dispose of disposers) dispose();
    disposers = [];
    await removeDir(base);
  });

  it("lets the authored provider win a shared name at rank 150 over rank 200", async () => {
    const catalog = await skills.catalog();
    const winner = catalog.find((skill) => skill.name === "shared-skill");
    expect(winner?.description).toBe("authored description");
    expect(winner?.path).toContain(join(base, "authored"));

    const loaded = await skills.load("shared-skill");
    expect(loaded.content).toContain("authored body");
    expect(loaded.content).not.toContain("pstack body");
  });
});

describe("core SkillFsProvider save/load round-trip", () => {
  let base: string;
  let projectRoot: string;

  beforeEach(async () => {
    base = await tempDir("harness-workflow-fs-skill-");
    projectRoot = join(base, "project");
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it("persists a skill to the layer root and loads it back", async () => {
    const skills = new SkillRegistryService();
    const dispose = skills.registerProvider(
      new SkillFsProvider({
        projectRoots: [projectRoot],
        customRoots: [],
        userRoots: [join(base, "user")],
        watch: false,
      })
    );
    const content = skillContent(
      "round-trip-skill",
      "round trip description",
      "round trip body"
    );

    try {
      await skills.save("round-trip-skill", content, "project");
      const persisted = await readFile(
        join(projectRoot, "round-trip-skill", "SKILL.md"),
        "utf8"
      );
      expect(persisted).toBe(content);

      const catalog = await skills.catalog();
      const entry = catalog.find(
        (skill) => skill.name === "round-trip-skill"
      );
      expect(entry?.source).toBe("project");
      expect(entry?.description).toBe("round trip description");

      const loaded = await skills.load("round-trip-skill");
      expect(loaded.content).toContain("round trip body");
      expect(loaded.source).toBe("project");
    } finally {
      dispose();
    }
  });
});
