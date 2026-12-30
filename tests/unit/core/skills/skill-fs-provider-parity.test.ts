import "reflect-metadata";
import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  SkillFsProvider,
  SKILL_FILE_MAX_BYTES,
} from "../../../../src/backend/core/skills/SkillFsProvider";
import {
  SkillRegistryService,
  type SkillProvider,
  type SkillCandidate,
  type SkillContent,
} from "../../../../src/backend/core/skills/SkillRegistryService";
import { normalizeSkillPreferences } from "../../../../src/shared/settings";
import { removeDir, tempDir, waitFor, waitForFsWatch } from "../tools/support";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

async function writeSkill(
  root: string,
  directory: string,
  content: string
): Promise<string> {
  const folder = join(root, directory);
  await mkdir(folder, { recursive: true });
  const file = join(folder, "SKILL.md");
  await writeFile(file, content, "utf8");
  return file;
}

describe("SkillFsProvider discovery parity", () => {
  let base: string;
  let savedHome: string | undefined;
  let savedHarnessHome: string | undefined;
  const providers: Array<() => void> = [];

  beforeEach(async () => {
    base = await tempDir("harness-skill-fs-parity-");
    savedHome = process.env.HOME;
    savedHarnessHome = process.env.HARNESS__HOME;
  });

  afterEach(async () => {
    while (providers.length) providers.pop()!();
    if (savedHome === undefined) delete process.env.HOME;
    else process.env.HOME = savedHome;
    if (savedHarnessHome === undefined) delete process.env.HARNESS__HOME;
    else process.env.HARNESS__HOME = savedHarnessHome;
    await removeDir(base);
  });

  it("[C1] scans the five filesystem roots by rank and keeps the workspace .harness root the write target", async () => {
    const projectRoot = join(base, "project");
    const workspace = join(projectRoot, "apps", "demo");
    const home = join(base, "home");
    const customRoot = join(base, "custom-skills");
    process.env.HOME = home;
    // The harness home (skills of the user layer) follows HARNESS__HOME.
    process.env.HARNESS__HOME = join(home, ".decaf-harness");
    await mkdir(join(projectRoot, ".git"), { recursive: true });
    await mkdir(workspace, { recursive: true });
    await mkdir(customRoot, { recursive: true });

    const reviewWorkspace = await writeSkill(
      join(workspace, ".harness", "skills"),
      "review",
      "---\nname: review\ndescription: workspace review\n---\n\nWORKSPACE REVIEW\n"
    );
    await writeSkill(
      join(projectRoot, ".harness", "skills"),
      "git-root-skill",
      "---\nname: git-root-skill\ndescription: git root\n---\n\nGIT ROOT\n"
    );
    await writeSkill(
      join(projectRoot, ".agents", "skills"),
      "project-agents-skill",
      "---\nname: project-agents-skill\ndescription: project agents\n---\n\nPROJECT AGENTS\n"
    );
    await writeSkill(
      customRoot,
      "custom-skill",
      "---\nname: custom-skill\ndescription: custom\n---\n\nCUSTOM\n"
    );
    await writeSkill(
      join(home, ".decaf-harness", "skills"),
      "user-skill",
      "---\nname: user-skill\ndescription: user\n---\n\nUSER\n"
    );
    await writeSkill(
      join(home, ".agents", "skills"),
      "user-agents-skill",
      "---\nname: user-agents-skill\ndescription: user agents\n---\n\nUSER AGENTS\n"
    );
    await writeSkill(
      join(home, ".agents", "skills"),
      "review",
      "---\nname: review\ndescription: user agents review\n---\n\nUSER AGENTS REVIEW\n"
    );

    const registry = new SkillRegistryService();
    const provider = new SkillFsProvider({ workspaceRoot: workspace, watch: false });
    providers.push(registry.registerProvider(provider));
    registry.configure(
      normalizeSkillPreferences({
        customRoots: [customRoot],
        watch: false,
      })
    );

    const snapshot = await registry.snapshot();
    expect(snapshot.complete).toBe(true);
    const byName = new Map(snapshot.skills.map((entry) => [entry.name, entry]));

    expect(byName.get("project-agents-skill")?.source).toBe("project-agents");
    expect(byName.get("custom-skill")?.source).toBe("custom");
    expect(byName.get("user-skill")?.source).toBe("user");
    expect(byName.get("user-agents-skill")?.source).toBe("user-agents");
    expect(byName.get("review")?.source).toBe("project");
    expect(byName.get("review")?.path).toBe(reviewWorkspace);
    expect(byName.get("git-root-skill")?.source).toBe("project");

    const loaded = await registry.load("review");
    expect(loaded.content).toContain("WORKSPACE REVIEW");
    expect(loaded.invocation).toEqual({
      modelInvocable: true,
      userInvocable: true,
    });

    await registry.save("written-skill", "Written body.", "project");
    expect(
      existsSync(
        join(workspace, ".harness", "skills", "written-skill", "SKILL.md")
      )
    ).toBe(true);
    expect(
      existsSync(
        join(projectRoot, ".harness", "skills", "written-skill", "SKILL.md")
      )
    ).toBe(false);
  });

  it("[C2] parses invocation keys into all four combinations and defaults omitted policies", async () => {
    const root = join(base, "skills");
    await writeSkill(
      root,
      "both-invocable",
      "---\nname: both-invocable\ndescription: both\n---\n\nBODY\n"
    );
    await writeSkill(
      root,
      "model-only",
      "---\nname: model-only\ndescription: model only\nuser-invocable: false\n---\n\nBODY\n"
    );
    await writeSkill(
      root,
      "user-only",
      "---\nname: user-only\ndescription: user only\ndisable-model-invocation: true\n---\n\nBODY\n"
    );
    await writeSkill(
      root,
      "neither",
      "---\nname: neither\ndescription: neither\ndisable-model-invocation: true\nuser-invocable: false\n---\n\nBODY\n"
    );

    const plainProvider: SkillProvider = {
      name: "plain",
      discover: async (): Promise<SkillCandidate[]> => [
        {
          name: "plain-skill",
          description: "No invocation policy",
          source: "custom",
        },
      ],
      load: async (name: string): Promise<SkillContent | undefined> =>
        name === "plain-skill"
          ? {
              name,
              description: "No invocation policy",
              source: "custom",
              invocation: { modelInvocable: true, userInvocable: true },
              content: "PLAIN",
            }
          : undefined,
    };

    const registry = new SkillRegistryService();
    const fsProvider = new SkillFsProvider({
      projectRoots: [root],
      projectAgentRoots: [],
      userRoots: [],
      userAgentRoots: [],
      watch: false,
    });
    providers.push(registry.registerProvider(fsProvider));
    providers.push(registry.registerProvider(plainProvider));

    const catalog = await registry.catalog();
    const byName = new Map(catalog.map((entry) => [entry.name, entry]));
    expect(byName.get("both-invocable")?.invocation).toEqual({
      modelInvocable: true,
      userInvocable: true,
    });
    expect(byName.get("model-only")?.invocation).toEqual({
      modelInvocable: true,
      userInvocable: false,
    });
    expect(byName.get("user-only")?.invocation).toEqual({
      modelInvocable: false,
      userInvocable: true,
    });
    expect(byName.get("neither")?.invocation).toEqual({
      modelInvocable: false,
      userInvocable: false,
    });
    expect(byName.get("plain-skill")?.invocation).toEqual({
      modelInvocable: true,
      userInvocable: true,
    });
  });

  it("[C3] skips an oversized file, an escaping symlink and a bad name with one warning each while a sibling loads", async () => {
    const root = join(base, "root");
    const outside = join(base, "outside");
    await mkdir(root, { recursive: true });
    await mkdir(outside, { recursive: true });
    await writeSkill(
      root,
      "good-skill",
      "---\nname: good-skill\ndescription: good\n---\n\nGOOD\n"
    );
    const big = join(root, "big-skill");
    await mkdir(big, { recursive: true });
    await writeFile(
      join(big, "SKILL.md"),
      `---\nname: big-skill\ndescription: big\n---\n\n${"a".repeat(
        SKILL_FILE_MAX_BYTES + 1024
      )}`,
      "utf8"
    );
    const outsideSkill = join(outside, "escape");
    await mkdir(outsideSkill, { recursive: true });
    await writeFile(
      join(outsideSkill, "SKILL.md"),
      "---\nname: escape\ndescription: escape\n---\n\nESCAPE\n",
      "utf8"
    );
    await symlink(outsideSkill, join(root, "escape"));
    await writeSkill(
      root,
      "Bad_Name",
      "---\ndescription: bad name\n---\n\nBAD\n"
    );

    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const provider = new SkillFsProvider({
        projectRoots: [root],
        projectAgentRoots: [],
        userRoots: [],
        userAgentRoots: [],
        watch: false,
      });
      const discovery = await provider.discover();
      expect(discovery.complete).toBe(true);
      expect(discovery.skills.map((entry) => entry.name)).toEqual([
        "good-skill",
      ]);
      const skippedWarnings = warn.mock.calls.filter((call) =>
        String(call[0] ?? "").includes("Skipping")
      );
      expect(skippedWarnings).toHaveLength(3);
    } finally {
      warn.mockRestore();
    }
  });

  it("loads and saves skills through symlinked project, user and custom roots while refusing an escaping symlink inside a symlinked root", async () => {
    const home = join(base, "home");
    process.env.HOME = home;
    // The harness home (skills of the user layer) follows HARNESS__HOME.
    process.env.HARNESS__HOME = join(home, ".decaf-harness");
    const realWorkspace = join(base, "real-workspace");
    const realProjectSkills = join(base, "real-project-skills");
    await mkdir(join(realWorkspace, ".harness"), { recursive: true });
    await mkdir(realProjectSkills, { recursive: true });
    await writeSkill(
      realProjectSkills,
      "project-linked",
      "---\nname: project-linked\ndescription: project linked\n---\n\nPROJECT LINKED\n"
    );
    await symlink(realProjectSkills, join(realWorkspace, ".harness", "skills"));
    const linkedWorkspace = join(base, "workspace-link");
    await symlink(realWorkspace, linkedWorkspace);

    const realUserHarness = join(base, "real-user-harness-skills");
    const realUserAgents = join(base, "real-user-agents-skills");
    await mkdir(realUserHarness, { recursive: true });
    await mkdir(realUserAgents, { recursive: true });
    await mkdir(join(home, ".decaf-harness"), { recursive: true });
    await mkdir(join(home, ".agents"), { recursive: true });
    await writeSkill(
      realUserHarness,
      "user-linked",
      "---\nname: user-linked\ndescription: user linked\n---\n\nUSER LINKED\n"
    );
    await writeSkill(
      realUserAgents,
      "user-agents-linked",
      "---\nname: user-agents-linked\ndescription: user agents linked\n---\n\nUSER AGENTS LINKED\n"
    );
    await symlink(realUserHarness, join(home, ".decaf-harness", "skills"));
    await symlink(realUserAgents, join(home, ".agents", "skills"));

    const realCustom = join(base, "real-custom-skills");
    await mkdir(realCustom, { recursive: true });
    await writeSkill(
      realCustom,
      "custom-linked",
      "---\nname: custom-linked\ndescription: custom linked\n---\n\nCUSTOM LINKED\n"
    );
    const linkedCustom = join(base, "custom-link");
    await symlink(realCustom, linkedCustom);

    const outside = join(base, "outside");
    await mkdir(outside, { recursive: true });
    await writeSkill(
      outside,
      "escape",
      "---\nname: escape\ndescription: escape\n---\n\nESCAPE\n"
    );
    await symlink(join(outside, "escape"), join(realProjectSkills, "escape"));

    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const registry = new SkillRegistryService();
      const provider = new SkillFsProvider({
        workspaceRoot: linkedWorkspace,
        customRoots: [linkedCustom],
        watch: false,
      });
      providers.push(registry.registerProvider(provider));
      registry.configure(
        normalizeSkillPreferences({
          customRoots: [linkedCustom],
          watch: false,
        })
      );

      const snapshot = await registry.snapshot();
      expect(snapshot.complete).toBe(true);
      const byName = new Map(snapshot.skills.map((entry) => [entry.name, entry]));
      expect([...byName.keys()].sort()).toEqual([
        "custom-linked",
        "project-linked",
        "user-agents-linked",
        "user-linked",
      ]);
      expect(byName.get("project-linked")?.source).toBe("project");
      expect(byName.get("user-linked")?.source).toBe("user");
      expect(byName.get("user-agents-linked")?.source).toBe("user-agents");
      expect(byName.get("custom-linked")?.source).toBe("custom");
      expect(byName.has("escape")).toBe(false);
      for (const [name, expected] of [
        ["project-linked", "PROJECT LINKED"],
        ["user-linked", "USER LINKED"],
        ["user-agents-linked", "USER AGENTS LINKED"],
        ["custom-linked", "CUSTOM LINKED"],
      ] as const) {
        const loaded = await registry.load(name);
        expect({ name, content: loaded.content }).toEqual({
          name,
          content: expect.stringContaining(expected),
        });
      }
      await expect(registry.load("escape")).rejects.toThrow(/SKILL_NOT_FOUND/);

      await registry.save("saved-through-link", "Saved body.", "custom");
      expect(
        existsSync(join(realCustom, "saved-through-link", "SKILL.md"))
      ).toBe(true);
      expect((await registry.load("saved-through-link")).content).toBe(
        "Saved body."
      );
      expect(
        provider.observeMutation(
          join(realProjectSkills, "project-linked", "SKILL.md")
        )
      ).toBe(true);
      expect(
        provider.observeMutation(join(outside, "escape", "SKILL.md"))
      ).toBe(false);

    } finally {
      warn.mockRestore();
    }
  });

  it("watches a symlinked root and notifies on a change inside the linked target", async () => {
    const realRoot = join(base, "real-watched-skills");
    await mkdir(realRoot, { recursive: true });
    await writeSkill(
      realRoot,
      "first-skill",
      "---\nname: first-skill\ndescription: first\n---\n\nFIRST\n"
    );
    const linkedRoot = join(base, "watched-link");
    await symlink(realRoot, linkedRoot);
    await waitForFsWatch([realRoot]);

    const provider = new SkillFsProvider({
      projectRoots: [linkedRoot],
      projectAgentRoots: [],
      userRoots: [],
      userAgentRoots: [],
      watch: true,
      debounceMs: 20,
    });
    let changes = 0;
    const dispose = provider.watch(() => {
      changes += 1;
    });
    providers.push(dispose);
    try {
      await waitFor(
        async () => {
          await writeSkill(
            realRoot,
            `watched-${changes}`,
            `---\nname: watched-${changes}\ndescription: watched\n---\n\nWATCHED\n`
          );
          return changes;
        },
        (count) => count > 0
      );
      expect(changes).toBeGreaterThan(0);
      const loaded = await provider.load("first-skill");
      expect(loaded?.content).toContain("FIRST");
    } finally {
      dispose();
    }
  });

  it("[C4] reports an unreadable root as incomplete, lists other roots, retries the next read and marks a throwing provider incomplete", async () => {
    const rootPath = join(base, "broken-root");
    const goodRoot = join(base, "good-root");
    await writeFile(rootPath, "not a directory", "utf8");
    await writeSkill(
      goodRoot,
      "existing-skill",
      "---\nname: existing-skill\ndescription: existing\n---\n\nEXISTING\n"
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const registry = new SkillRegistryService();
      const provider = new SkillFsProvider({
        projectRoots: [rootPath, goodRoot],
        projectAgentRoots: [],
        userRoots: [],
        userAgentRoots: [],
        watch: false,
      });
      providers.push(registry.registerProvider(provider));

      const first = await registry.snapshot();
      expect(first.complete).toBe(false);
      expect(first.skills.map((entry) => entry.name)).toEqual([
        "existing-skill",
      ]);

      await rm(rootPath, { force: true });
      await writeSkill(
        rootPath,
        "late-skill",
        "---\nname: late-skill\ndescription: late\n---\n\nLATE\n"
      );

      const second = await registry.snapshot();
      expect(second.complete).toBe(true);
      expect(second.skills.map((entry) => entry.name)).toEqual([
        "existing-skill",
        "late-skill",
      ]);

      const throwingProvider: SkillProvider = {
        name: "throwing",
        discover: async () => {
          throw new Error("boom");
        },
        load: async () => undefined,
      };
      providers.push(registry.registerProvider(throwingProvider));
      const third = await registry.snapshot();
      expect(third.complete).toBe(false);
      expect(third.skills.map((entry) => entry.name)).toEqual([
        "existing-skill",
        "late-skill",
      ]);
    } finally {
      warn.mockRestore();
    }
  });
});
