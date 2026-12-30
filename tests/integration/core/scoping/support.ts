import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/board/BoardService";
import "../../../../src/backend/core/board/BoardSourceRegistry";
import "../../../../src/backend/core/project/ProjectService";
import "../../../../src/backend/core/scoping/CredentialBindingService";
import "../../../../src/backend/core/scoping/EffectiveBindingResolver";
import "../../../../src/backend/core/scoping/IntegrationBindingService";
import "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import "../../../../src/backend/core/studio/AgentProfileService";
import "../../../../src/backend/core/task/TaskService";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import type { BoardService } from "../../../../src/backend/core/board/BoardService";
import type { BoardSourceRegistry } from "../../../../src/backend/core/board/BoardSourceRegistry";
import type { ProjectService } from "../../../../src/backend/core/project/ProjectService";
import type { CredentialBindingService } from "../../../../src/backend/core/scoping/CredentialBindingService";
import type { EffectiveBindingResolver } from "../../../../src/backend/core/scoping/EffectiveBindingResolver";
import type { IntegrationBindingService } from "../../../../src/backend/core/scoping/IntegrationBindingService";
import type { TaskService } from "../../../../src/backend/core/task/TaskService";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";

const SERVICE_KEYS = [
  "harness-projects",
  "harness-credential-bindings",
  "harness-integration-bindings",
  "harness-effective-bindings",
  "harness-board",
  "harness-board-columns",
  "harness-board-sources",
  "harness-board-sync",
  "harness-secret-store",
  "harness-tasks",
  "harness-workspace-registry",
  "harness-agent-profiles",
  // ModelService singletons bind a repository to the adapter current when the
  // first service using them is constructed, so they must be dropped per boot.
  "ProjectService",
  "CredentialBindingService",
  "IntegrationBindingService",
  "TaskService",
  "TaskDependencyService",
  "TaskMessageService",
  "BoardColumnRowService",
  "AgentProfileService",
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

export interface ScopingUnit {
  alias: string;
  projects: ProjectService;
  credentials: CredentialBindingService;
  integrations: IntegrationBindingService;
  effective: EffectiveBindingResolver;
  registry: WorkspaceRegistry;
  board: BoardService;
  sources: BoardSourceRegistry;
  tasks: TaskService;
  newWorkspace(title?: string): Promise<string>;
  dispose(): Promise<void>;
}

/**
 * Boots the real scoping, project, workspace, task, and board services on a
 * fresh RAM adapter. Each call owns its adapter, workspace roots, and
 * singleton instances so the next case starts from an empty store.
 */
export async function bootScopingUnit(
  prefix: string
): Promise<ScopingUnit> {
  const alias = `${prefix}-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  resetSingletons();

  const registry = Service.get<WorkspaceRegistry>(
    "harness-workspace-registry"
  );
  const disposeRegistry = await registry.initialize(
    {},
    {
      adapter: "ram",
      alias,
      watch: false,
      allowedRoots: [tmpdir()],
    }
  );

  const projects = Service.get<ProjectService>("harness-projects");
  const credentials = Service.get<CredentialBindingService>(
    "harness-credential-bindings"
  );
  const integrations = Service.get<IntegrationBindingService>(
    "harness-integration-bindings"
  );
  const effective = Service.get<EffectiveBindingResolver>(
    "harness-effective-bindings"
  );
  const board = Service.get<BoardService>("harness-board");
  const sources = Service.get<BoardSourceRegistry>("harness-board-sources");
  const tasks = Service.get<TaskService>("harness-tasks");

  const roots: string[] = [];

  return {
    alias,
    projects,
    credentials,
    integrations,
    effective,
    registry,
    board,
    sources,
    tasks,
    async newWorkspace(title = "Workspace"): Promise<string> {
      const path = await mkdtemp(join(tmpdir(), `harness-scoping-${prefix}-`));
      roots.push(path);
      const created = await registry.create({ path, title });
      return created.workspace.workspaceId;
    },
    async dispose(): Promise<void> {
      disposeRegistry();
      await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
      Adapter.unregister(alias);
      resetSingletons();
    },
  };
}
