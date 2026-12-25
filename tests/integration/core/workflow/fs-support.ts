import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Adapter,
  ModelService,
  Repository,
  Service,
  type ModelService as ModelServiceType,
} from "@decaf-ts/core";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/workflow/WorkflowService";
import type { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import {
  Workflow,
  WorkflowRun,
  WorkflowVersion,
} from "../../../../src/backend/core/workflow/models";
import { CostRow } from "../../../../src/backend/core/cost/CostRow";

const SERVICE_KEYS = ["harness-workflows", "harness-agent-profiles", "harness-cost"];

const MODEL_SERVICES = [Workflow, WorkflowVersion, WorkflowRun, CostRow] as const;

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function registryCache(): RegistryCache["cache"] {
  return (Injectables.getRegistry() as unknown as RegistryCache).cache;
}

/**
 * Clears the injectable service singletons, the repository cache, and the
 * lazily-bound repository of every workflow/cost model service so a freshly
 * booted adapter is the one the subsequent operations resolve. Without the
 * `_repository` reset a `ModelService` cached in a previous test keeps a
 * reference to that test's adapter even after `Adapter.unregister`, which would
 * silently route the CAS to the wrong database.
 */
export function resetHarnessCaches(): void {
  const cache = registryCache();
  for (const key of SERVICE_KEYS) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) {
    delete repositories[key];
  }
  for (const model of MODEL_SERVICES) {
    try {
      const service = ModelService.forModel(model) as ModelServiceType<any>;
      (service as unknown as { _repository?: unknown })._repository = undefined;
    } catch {
      // A model that is not registered yet stays unbound and will resolve on
      // its first use against the current adapter.
    }
  }
}

export interface WorkflowUnit {
  alias: string;
  adapter: Adapter<any, any, any, any>;
  workflows: WorkflowService;
  dispose(): Promise<void>;
}

/**
 * Boots the real {@link WorkflowService} on a fresh RAM or filesystem adapter,
 * wired through the same decaf injectable registry the server uses. The fs form
 * is the cross-process database used by the atomic-CAS parity test.
 */
export async function bootWorkflowUnit(options: {
  adapter: "ram" | "fs";
  root?: string;
  alias?: string;
}): Promise<WorkflowUnit> {
  const alias = options.alias ?? `harness-workflow-cas-${randomUUID()}`;
  const adapter =
    options.adapter === "fs"
      ? new HarnessFilesystemAdapter(
          { user: "harness", rootDir: options.root, watch: false },
          alias
        )
      : new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  resetHarnessCaches();

  const workflows = Service.get<WorkflowService>("harness-workflows");
  return {
    alias,
    adapter: adapter as unknown as Adapter<any, any, any, any>,
    workflows,
    async dispose(): Promise<void> {
      await adapter.shutdown();
      Adapter.unregister(alias);
      resetHarnessCaches();
    },
  };
}
