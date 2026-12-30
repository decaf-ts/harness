import "reflect-metadata";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Context, Service } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { registerContextLoaders, type ContextWiringTarget } from "../../../../src/backend/core/context/index";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { FsWriteTool } from "../../../../src/backend/core/tools/builtin/fs.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { SkillFsProvider } from "../../../../src/backend/core/skills/SkillFsProvider";
import { SkillRegistryService } from "../../../../src/backend/core/skills/SkillRegistryService";
import {
  DEFAULT_WORK_FOLDER,
  normalizeWorkFolderSetting,
  resolveWorkFolder,
  workFolderPaths,
  workFolderSkillRoots,
} from "../../../../src/backend/core/workspace/workFolder";
import { removeDir, tempDir, waitFor } from "../tools/support";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("the work folder of a workspace", () => {
  const roots: string[] = [];
  const restore: Array<() => void> = [];

  async function workspace(prefix = "harness-work-folder-"): Promise<string> {
    const root = await tempDir(prefix);
    roots.push(root);
    return root;
  }

  function storedWorkFolder(value: unknown): void {
    const spy = vi.spyOn(Service, "get").mockImplementation((key: string) => {
      if (key === "harness-workspace-settings") {
        return { get: async () => ({ workFolder: value }) } as never;
      }
      if (key === "harness-session-secrets") {
        return { assertUnmasked: async () => undefined } as never;
      }
      throw new Error(`no service ${key}`);
    });
    restore.push(() => spy.mockRestore());
  }

  afterEach(async () => {
    while (restore.length) restore.pop()!();
    vi.restoreAllMocks();
    while (roots.length) await removeDir(roots.pop()!);
  });

  it("names the work folder in the workspace prompt section", async () => {
    const root = await workspace();
    storedWorkFolder("docs/ai");
    const bus = new EventBus();
    const prompts = new SystemPromptService();
    const effects: Array<() => void> = [];
    const target: ContextWiringTarget = {
      context: new Context(),
      bus,
      prompts,
      sessions: {
        getSession: async () => ({ sessionId: "session-1", workspaceId: "workspace-1" }),
      } as unknown as SessionLogService,
      effect: (disposer: () => void) => effects.push(disposer),
    };
    await registerContextLoaders(target, {
      workspaceRoot: root,
      folderOf: async () => root,
      enableInstructions: false,
      enableTimeContext: false,
      enableLatestReminder: false,
      enableFileReferenceContext: false,
    });
    try {
      const assembly = await prompts.assemble({ sessionId: "session-1" });
      expect(assembly.system).toContain(`Workspace root: ${root}`);
      expect(assembly.system).toContain(
        `Work folder: ${join(root, "docs", "ai")} (relative to the workspace root: docs/ai; read and write project documents, plans and specs there; created when you first write to it)`
      );
    } finally {
      while (effects.length) effects.pop()!();
      bus.clear();
    }
  });

  it("discovers skills of the work folder in the project layer", async () => {
    const root = await workspace();
    let relative = "workdocs/ai";
    const write = async (folder: string, name: string, text: string): Promise<void> => {
      const dir = join(root, folder, "skills", name);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${name} skill\n---\n\n${text}\n`, "utf8");
    };
    await write("workdocs/ai", "plan-work", "WORK FOLDER SKILL");
    const provider = new SkillFsProvider({
      workspaceRoot: root,
      watch: false,
      userRoots: [],
      userAgentRoots: [],
      extraProjectRoots: async () => [join(root, relative, "skills")],
    });
    const registry = new SkillRegistryService();
    const dispose = registry.registerProvider(provider);
    try {
      const first = await registry.snapshot();
      expect(first.skills.map((skill) => skill.name)).toContain("plan-work");
      const loaded = await registry.load("plan-work");
      expect(loaded.content).toContain("WORK FOLDER SKILL");
      expect(loaded.source).toBe("project");

      await write("notes/ai", "write-plan", "NEW FOLDER SKILL");
      relative = "notes/ai";
      provider.refreshRoots();
      const next = await waitFor(
        () => registry.snapshot(),
        (snapshot) => snapshot.skills.some((skill) => skill.name === "write-plan")
      );
      expect(next.skills.map((skill) => skill.name)).toEqual(["write-plan"]);
    } finally {
      dispose();
    }
  });

  it("creates the work folder on the first write and not before", async () => {
    const root = await workspace();
    storedWorkFolder(DEFAULT_WORK_FOLDER);
    const location = await resolveWorkFolder(root);
    expect(location.relative).toBe(DEFAULT_WORK_FOLDER);
    expect(location.absolute).toBe(join(root, "workdocs", "ai"));
    // Neither resolving nor reading the setting creates the folder.
    expect(existsSync(location.absolute)).toBe(false);

    const writer = new FsWriteTool({ workspaceRoot: root });
    const context: ToolExecutionContext = {
      sessionId: "session-1",
      workspaceRoot: root,
      workingDirectory: join(root, ".harness", "sessions", "session-1"),
    };
    const written = await writer.execute(
      { path: join(location.relative, "plan.md"), content: "# Plan\n" },
      context
    );
    expect(written.isError).toBeFalsy();
    expect(existsSync(location.absolute)).toBe(true);
    expect(existsSync(join(location.absolute, "plan.md"))).toBe(true);
  });

  it("resolves only the given workspace roots, never the registered workspaces", async () => {
    const first = await workspace();
    const second = await workspace();
    storedWorkFolder("docs");
    const spy = vi.spyOn(Service, "get").mockImplementation((key: string) => {
      if (key === "harness-workspace-settings") return { get: async () => ({ workFolder: "docs" }) } as never;
      if (key === "harness-workspace-registry") {
        return {
          list: async () => [{ path: first }, { path: second }, { path: first }],
        } as never;
      }
      throw new Error(`no service ${key}`);
    });
    restore.push(() => spy.mockRestore());
    expect(await workFolderPaths([first, first])).toEqual([join(first, "docs")]);
    expect(await workFolderSkillRoots(first)).toEqual([join(first, "docs", "skills")]);
  });

  it("H4 takes work-folder skills only from the server root, like .harness/skills", async () => {
    const server = await workspace();
    const other = await workspace();
    storedWorkFolder("workdocs/ai");
    const write = async (root: string, name: string, text: string): Promise<void> => {
      const dir = join(root, "workdocs", "ai", "skills", name);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${name} skill\n---\n\n${text}\n`, "utf8");
    };
    await write(server, "server-skill", "SERVER OWN");
    await write(other, "other-skill", "OTHER WORKSPACE");
    const spy = vi.spyOn(Service, "get").mockImplementation((key: string) => {
      if (key === "harness-workspace-settings") return { get: async () => ({ workFolder: "workdocs/ai" }) } as never;
      if (key === "harness-workspace-registry") {
        return { list: async () => [{ path: server }, { path: other }] } as never;
      }
      throw new Error(`no service ${key}`);
    });
    restore.push(() => spy.mockRestore());
    const provider = new SkillFsProvider({
      workspaceRoot: server,
      watch: false,
      userRoots: [],
      userAgentRoots: [],
      extraProjectRoots: () => workFolderSkillRoots(server),
    });
    const registry = new SkillRegistryService();
    const dispose = registry.registerProvider(provider);
    try {
      const snapshot = await registry.snapshot();
      expect(snapshot.skills.map((skill) => skill.name)).toEqual(["server-skill"]);
      await expect(registry.load("other-skill")).rejects.toThrow();
    } finally {
      dispose();
    }
  });

  it("normalises a stored value and falls back to the default for an invalid one", () => {
    expect(normalizeWorkFolderSetting(undefined)).toBe(DEFAULT_WORK_FOLDER);
    expect(normalizeWorkFolderSetting("  ")).toBe(DEFAULT_WORK_FOLDER);
    expect(normalizeWorkFolderSetting("docs\\ai")).toBe("docs/ai");
    for (const invalid of ["/abs", "C:/x", "a/./b", "a/../b", "a//b", 42]) {
      expect(normalizeWorkFolderSetting(invalid)).toBe(DEFAULT_WORK_FOLDER);
    }
  });
});
