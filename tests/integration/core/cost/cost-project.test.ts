import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EventBus, SESSION_EVENT_CHANNEL } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import "../../../../src/backend/core/cost/CostService";
import "../../../../src/backend/core/project/ProjectService";
import "../../../../src/backend/core/session/SessionLogService";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import type { ProjectService } from "../../../../src/backend/core/project/ProjectService";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SERVICE_KEYS = [
  "harness-projects",
  "harness-workspace-registry",
  "harness-sessions",
  "harness-cost",
  "ProjectService",
] as const;

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function resetSingletons(): void {
  const registry = Injectables.getRegistry() as unknown as RegistryCache;
  for (const key of SERVICE_KEYS) {
    const entry = registry.cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
}

interface CostUnit {
  alias: string;
  bus: EventBus;
  projects: ProjectService;
  registry: WorkspaceRegistry;
  sessions: SessionLogService;
  cost: CostService;
  newWorkspace(title?: string): Promise<string>;
  registerFolder(path: string, title: string): Promise<string>;
  dispose(): Promise<void>;
}

async function bootCostUnit(prefix: string): Promise<CostUnit> {
  const alias = `${prefix}-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  resetSingletons();

  const registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
  const disposeRegistry = await registry.initialize(
    {},
    {
      adapter: "ram",
      alias,
      watch: false,
      allowedRoots: [tmpdir()],
    } as never
  );
  const projects = Service.get<ProjectService>("harness-projects");
  const sessions = Service.get<SessionLogService>("harness-sessions");
  await sessions.initialize({ adapter: "ram", alias });
  const bus = new EventBus();
  bus.clear();
  const cost = Service.get<CostService>("harness-cost");
  cost.initialize({ bus, sessions });

  const roots: string[] = [];
  const registerFolder = async (path: string, title: string): Promise<string> => {
    const created = await registry.create({ path, title });
    return created.workspace.workspaceId;
  };

  return {
    alias,
    bus,
    projects,
    registry,
    sessions,
    cost,
    async registerFolder(path: string, title: string): Promise<string> {
      roots.push(path);
      return registerFolder(path, title);
    },
    async newWorkspace(title = "Workspace"): Promise<string> {
      const path = await mkdtemp(join(tmpdir(), `harness-cost-${prefix}-`));
      roots.push(path);
      return registerFolder(path, title);
    },
    async dispose(): Promise<void> {
      await cost.dispose();
      disposeRegistry();
      await Promise.all(
        roots.map((root) => rm(root, { recursive: true, force: true }))
      );
      bus.clear();
      Adapter.unregister(alias);
      resetSingletons();
    },
  };
}

describe("a model call takes the project of its conversation folder (integration)", () => {
  let unit: CostUnit;

  beforeEach(async () => {
    unit = await bootCostUnit("harness-cost-project");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  const call = async (sessionId: string): Promise<void> => {
    const event = await unit.sessions.append(sessionId, "assistant/message", {
      provider: "acme",
      message: { model: "chat" },
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    await unit.bus.dispatch(SESSION_EVENT_CHANNEL, event);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  it("a call of a conversation has the project of its folder", async () => {
    const workspaceId = await unit.newWorkspace("Folder");
    const project = await unit.projects.create({
      name: "Project",
      key: "PRJ",
      workspaceId,
    });
    const session = await unit.sessions.createSession({
      title: "Conversation",
      model: "chat",
      workspaceId,
    });

    await call(session.sessionId);

    const rows = unit.cost.rows(session.sessionId);
    expect(rows).toHaveLength(1);
    expect(rows[0].projectId).toBe(project.id);
    expect(unit.cost.errorsSeen()).toEqual([]);
  });

  it("a linked worktree counts for the project of its main checkout", async () => {
    const root = await mkdtemp(join(tmpdir(), "harness-cost-worktree-"));
    const mainPath = join(root, "main");
    const wtPath = join(root, "wt");
    await mkdir(join(mainPath, ".git", "worktrees", "wt"), { recursive: true });
    await mkdir(wtPath, { recursive: true });
    await writeFile(
      join(wtPath, ".git"),
      `gitdir: ${join(mainPath, ".git", "worktrees", "wt")}\n`,
      "utf8"
    );
    try {
      const mainId = await unit.registerFolder(mainPath, "Main");
      const wtId = await unit.registerFolder(wtPath, "Worktree");
      const project = await unit.projects.create({
        name: "Worktree Project",
        key: "WTP",
        workspaceId: mainId,
      });
      const session = await unit.sessions.createSession({
        title: "Conversation",
        model: "chat",
        workspaceId: wtId,
      });

      await call(session.sessionId);

      const rows = unit.cost.rows(session.sessionId);
      expect(rows).toHaveLength(1);
      expect(rows[0].projectId).toBe(project.id);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("[C6] a folder put in another project moves and its call takes that project", async () => {
    const workspaceId = await unit.newWorkspace("Shared");
    await unit.projects.create({
      name: "First",
      key: "FST",
      workspaceId,
    });
    const second = await unit.projects.create({
      name: "Second",
      key: "SND",
      workspaceId,
    });
    const session = await unit.sessions.createSession({
      title: "Conversation",
      model: "chat",
      workspaceId,
    });

    await call(session.sessionId);

    const rows = unit.cost.rows(session.sessionId);
    expect(rows).toHaveLength(1);
    expect(rows[0].projectId).toBe(second.id);
    await expect(unit.projects.listByWorkspace(workspaceId)).resolves.toEqual([
      expect.objectContaining({ id: second.id }),
    ]);
  });

  it("a failure of the projects keeps the call with no project", async () => {
    const workspaceId = await unit.newWorkspace("Folder");
    const session = await unit.sessions.createSession({
      title: "Conversation",
      model: "chat",
      workspaceId,
    });
    const registry = Injectables.getRegistry() as unknown as RegistryCache;
    const entry = registry.cache[Symbol.for("harness-projects")];
    entry.instance = {
      projectOf: async () => {
        throw new Error("projects unavailable");
      },
    };

    await call(session.sessionId);

    const rows = unit.cost.rows(session.sessionId);
    expect(rows).toHaveLength(1);
    expect(rows[0].projectId).toBeUndefined();
    expect(unit.cost.errorsSeen().map((error) => error.message)).toContain(
      "projects unavailable"
    );
  });
});
