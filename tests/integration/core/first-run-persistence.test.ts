import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { ProjectService } from "../../../src/backend/core/project/ProjectService";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SessionGraphInvolvementService } from "../../../src/backend/core/session/graphInvolvement";
import type { WorkspaceRegistry } from "../../../src/backend/core/workspace/WorkspaceRegistry";
import { SessionsApiService } from "../../../src/backend/server/services/SessionsApiService";
import "../../../src/backend/core/project/ProjectService";
import "../../../src/backend/core/scoping/CredentialBindingService";
import "../../../src/backend/core/scoping/EffectiveBindingResolver";
import "../../../src/backend/core/task/TaskService";
import "../../../src/backend/core/workspace/WorkspaceRegistry";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const RESET_KEYS = [
  "harness-projects",
  "harness-workspace-registry",
  "harness-credential-bindings",
  "harness-effective-bindings",
  "harness-tasks",
  "harness-session-graph",
  "harness-session-api",
  "ProjectService",
  "CredentialBindingService",
  "TaskService",
  "TaskDependencyService",
] as const;

function resetSingletons(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  for (const key of RESET_KEYS) {
    const entry = registry.cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
}

interface FirstRunRuntime {
  projects: ProjectService;
  registry: WorkspaceRegistry;
  sessions: SessionLogService;
  api: SessionsApiService;
  dispose(): Promise<void>;
}

interface FirstRunConfig {
  root: string;
  registryAlias: string;
  sessionsAlias: string;
}

/**
 * Boots the project/workspace registry on one fs root and the session log on a
 * sibling root. The two persistence owners each construct their own adapter, so
 * they are kept on separate aliases and directories rather than sharing one.
 */
async function bootFirstRun(config: FirstRunConfig): Promise<FirstRunRuntime> {
  const { root, registryAlias, sessionsAlias } = config;
  resetSingletons();

  const registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
  await registry.initialize(
    {},
    {
      adapter: "fs",
      alias: registryAlias,
      root: join(root, "registry"),
      watch: false,
      allowedRoots: [root],
    }
  );
  Adapter.setCurrent(registryAlias);

  const projects = Service.get<ProjectService>("harness-projects");
  const sessions = new SessionLogService();
  await sessions.initialize({
    adapter: "fs",
    alias: sessionsAlias,
    root: join(root, "sessions"),
    watch: false,
  });

  const graph = new SessionGraphInvolvementService();
  (graph as unknown as { sessions: SessionLogService }).sessions = sessions;
  const llm = new LlmSelector();
  llm.setDefaultSelection({ provider: "mock", model: "mock-model" });
  const api = new SessionsApiService();
  const injected = api as unknown as {
    sessions: SessionLogService;
    graphSignalService: SessionGraphInvolvementService;
    llm: LlmSelector;
    agents: unknown;
  };
  injected.sessions = sessions;
  injected.graphSignalService = graph;
  injected.llm = llm;
  injected.agents = {};

  return {
    projects,
    registry,
    sessions,
    api,
    async dispose(): Promise<void> {
      await registry.dispose();
      resetSingletons();
      for (const alias of [registryAlias, sessionsAlias]) {
        try {
          Adapter.unregister(alias);
        } catch {
          // the owning service may have released it already
        }
      }
    },
  };
}

describe("integration: clean first-run and persistent project/workspace/session data", () => {
  let root: string;
  let registryAlias: string;
  let sessionsAlias: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-first-run-"));
    registryAlias = `harness-first-run-registry-${randomUUID()}`;
    sessionsAlias = `harness-first-run-sessions-${randomUUID()}`;
  });

  afterEach(async () => {
    resetSingletons();
    for (const alias of [registryAlias, sessionsAlias]) {
      try {
        Adapter.unregister(alias);
      } catch {
        // nothing booted this iteration
      }
    }
    await rm(root, { recursive: true, force: true });
  });

  it("starts empty and keeps a created project, workspace, session, and its context across a restart", async () => {
    let projectId: string;
    let workspaceId: string;
    let sessionId: string;

    const first = await bootFirstRun({ root, registryAlias, sessionsAlias });
    try {
      expect(await first.projects.list()).toEqual([]);
      expect(await first.registry.list()).toEqual([]);
      expect(await first.sessions.listSessions()).toEqual([]);

      const project = await first.projects.create({
        name: "Persisted project",
        key: "PERSIST",
      });
      projectId = project.id;

      const workspacePath = await mkdtemp(join(root, "ws-"));
      const workspace = await first.registry.create({
        path: workspacePath,
        title: "Persisted workspace",
      });
      workspaceId = workspace.workspace.workspaceId;

      const session = await first.api.create({ projectId });
      sessionId = session.sessionId;
      await first.api.setSettings(sessionId, { theme: "dark", zoom: 1.25 });
    } finally {
      await first.dispose();
    }

    const second = await bootFirstRun({ root, registryAlias, sessionsAlias });
    try {
      const projects = await second.projects.list();
      expect(projects.map((entry) => entry.id)).toContain(projectId);

      const workspaces = await second.registry.list();
      expect(workspaces.map((entry) => entry.workspaceId)).toContain(workspaceId);

      const sessions = await second.sessions.listSessions();
      expect(sessions.map((entry) => entry.sessionId)).toContain(sessionId);

      const reloaded = await second.api.get(sessionId);
      expect(reloaded.projectId).toBe(projectId);
      expect(reloaded.settings).toEqual({ theme: "dark", zoom: 1.25 });
      expect(await second.api.getContext(sessionId)).toEqual({
        sessionId,
        scope: "project",
        projectId,
      });
    } finally {
      await second.dispose();
    }
  });
});
