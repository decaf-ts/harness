import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository, type Context } from "@decaf-ts/core";
import { FilesystemAdapter } from "@decaf-ts/core/fs";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import {
  COMPOSABLE_MEMORY_API_VERSION,
  type MemoryActionOffer,
  type MemoryEvidence,
  type MemoryMutationReceipt,
  type MemoryProviderDefinition,
  type MemoryProviderField,
  type MemoryProjectionRequest,
  type MemoryReadGrant,
  type MemorySourceDriver,
  type MemorySourceFacts,
  type MemorySourceRuntimeContext,
  type MemorySourceAction,
  type MemorySourceRoute,
  type MemoryViewRequest,
} from "../../../../plugins/memory/src/contracts";
import { createLocalProviderDefinition } from "../../../../plugins/memory/src/providers/local";
import { LayeredMemoryService } from "../../../../plugins/memory/src/services/LayeredMemoryService";
import { MemoryProviderRegistryService } from "../../../../plugins/memory/src/services/MemoryProviderRegistryService";
import { MemorySnapshotService } from "../../../../plugins/memory/src/services/MemorySnapshotService";
import { MemoryStrategyService } from "../../../../plugins/memory/src/services/MemoryStrategyService";
import { MemoryViewService } from "../../../../plugins/memory/src/services/MemoryViewService";

const MEMORY_MODEL_SERVICE = "MemoryEntryService";

const MEMORY_SERVICE_KEYS = [
  "harness-memory",
  "harness-memory-providers",
  "harness-memory-snapshots",
  "harness-memory-strategies",
  "harness-memory-views",
  "harness-memory-skill-ledger",
  "harness-memory-skill-lifecycle",
  MEMORY_MODEL_SERVICE,
] as const;

/**
 * Drops every cached memory-plugin singleton so `new <Service>()` builds a
 * fresh instance bound to the adapter current for this case.
 */
export function resetMemoryServices(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  for (const key of MEMORY_SERVICE_KEYS) {
    const entry = registry.cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
}

/**
 * Drops the cached `ModelService<MemoryEntry>` singleton so the next service
 * instance binds its repository to the adapter that is current now.
 */
export function resetMemoryModelService(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  for (const service of [
    MEMORY_MODEL_SERVICE,
    "MemorySkillVersionService",
    "MemorySkillAliasService",
  ]) {
    const entry = registry.cache[Symbol.for(service)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache: Record<string, unknown>;
  })._cache;
  const tables = [
    "harness_memory_entries",
    "harness_memory_skill_versions",
    "harness_memory_skill_aliases",
  ];
  for (const key of Object.keys(repositories)) {
    if (
      tables.some(
        (table) => key === table || key.startsWith(`${table}_`)
      )
    ) {
      delete repositories[key];
    }
  }
}

export interface MemoryUnit {
  alias: string;
  root?: string;
  memory: LayeredMemoryService;
  providers: MemoryProviderRegistryService;
  strategies: MemoryStrategyService;
  views: MemoryViewService;
  snapshots: MemorySnapshotService;
  dispose(): Promise<void>;
}

export interface MemoryUnitOptions {
  kind?: "ram" | "fs";
  root?: string;
  alias?: string;
  registerLocal?: boolean;
}

/**
 * Boots the real memory services on a freshly initialized adapter.
 *
 * Production wires these through decaf `@service` property injection; the unit
 * tests wire the exact same instances explicitly so each case can own its
 * adapter and drop cached singletons deterministically.
 */
export async function bootMemoryUnit(
  prefix: string,
  options: MemoryUnitOptions = {}
): Promise<MemoryUnit> {
  const kind = options.kind ?? "ram";
  const alias =
    options.alias ?? `${prefix}-${randomUUID()}`;
  const root =
    kind === "fs"
      ? options.root ??
        (await mkdtemp(join(tmpdir(), `harness-memory-unit-${prefix}-`)))
      : undefined;

  const adapter =
    kind === "fs"
      ? new FilesystemAdapter(
          { user: "harness", rootDir: root as string, watch: false },
          alias
        )
      : new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  resetMemoryServices();
  resetMemoryModelService();

  const memory = new LayeredMemoryService();
  const providers = new MemoryProviderRegistryService();
  const strategies = new MemoryStrategyService();
  const views = new MemoryViewService();
  const snapshots = new MemorySnapshotService();
  (views as unknown as {
    providers: MemoryProviderRegistryService;
    strategies: MemoryStrategyService;
  }).providers = providers;
  (views as unknown as { strategies: MemoryStrategyService }).strategies =
    strategies;
  (snapshots as unknown as { memory: LayeredMemoryService }).memory = memory;

  const disposers: Array<() => void> = [];
  if (options.registerLocal !== false) {
    disposers.push(
      providers.registerProvider(createLocalProviderDefinition(memory))
    );
  }

  return {
    alias,
    ...(root === undefined ? {} : { root }),
    memory,
    providers,
    strategies,
    views,
    snapshots,
    async dispose(): Promise<void> {
      for (const dispose of disposers.splice(0)) dispose();
      Adapter.unregister(alias);
      resetMemoryServices();
      resetMemoryModelService();
    },
  };
}

export const TEST_ROUTE: MemorySourceRoute = {
  id: "search",
  description: "Search this test source.",
  capability: "search",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: { query: { type: "string" } },
  },
  maxCalls: 4,
  maxResults: 10,
  maxCharacters: 200,
};

export const TEST_ACTION: MemorySourceAction = {
  id: "mutate",
  description: "Mutate this test source.",
  capability: "write",
  inputSchema: {
    type: "object",
    additionalProperties: true,
  },
};

export interface TestProviderOptions {
  id?: string;
  typeId?: string;
  role?: string;
  packageName?: string;
  capabilities?: string[];
  routes?: MemorySourceRoute[];
  actions?: MemorySourceAction[];
  routeIds?: string[];
  actionIds?: string[];
  fields?: MemoryProviderField[];
  secretRefs?: Record<string, string>;
  resolveSecret?: (reference: string) => Promise<string>;
  project?: (
    request: MemoryProjectionRequest,
    context: MemorySourceRuntimeContext
  ) => ReturnType<NonNullable<MemorySourceDriver["project"]>>;
  query?: (
    request: Parameters<NonNullable<MemorySourceDriver["query"]>>[0],
    context: MemorySourceRuntimeContext
  ) => ReturnType<NonNullable<MemorySourceDriver["query"]>>;
  mutate?: (
    request: Parameters<NonNullable<MemorySourceDriver["mutate"]>>[0],
    context: MemorySourceRuntimeContext
  ) => ReturnType<NonNullable<MemorySourceDriver["mutate"]>>;
}

export interface TestProviderState {
  driver?: MemorySourceDriver;
  context?: MemorySourceRuntimeContext;
  requests: {
    facts: MemoryViewRequest[];
    project: MemoryProjectionRequest[];
    query: unknown[];
    mutate: unknown[];
  };
}

export function defaultGrant(
  context: MemorySourceRuntimeContext,
  revision = "rev-1"
): MemoryReadGrant {
  return {
    id: `${context.sourceInstanceKey}/grant/${revision}`,
    sourceInstanceKey: context.sourceInstanceKey,
    schema: "test-memory/v1",
    value: [],
    revision,
    consistency: "exact-snapshot",
  };
}

/**
 * Builds a real provider definition whose driver methods the caller can
 * override, so View/Route/Action protocol cases can drive exact receipts,
 * evidence, and projection payloads without mocking the services under test.
 */
export function createTestProvider(
  options: TestProviderOptions = {}
): {
  definition: MemoryProviderDefinition;
  state: TestProviderState;
} {
  const id = options.id ?? "test-provider";
  const typeId = options.typeId ?? "test-source";
  const role = options.role ?? "narrative";
  const routes = options.routes ?? [TEST_ROUTE];
  const actions = options.actions ?? [TEST_ACTION];
  const capabilities = options.capabilities ?? [
    "status",
    "project",
    "search",
    "write",
  ];
  const state: TestProviderState = {
    requests: { facts: [], project: [], query: [], mutate: [] },
  };

  const definition: MemoryProviderDefinition = {
    descriptor: {
      id,
      label: "Test memory provider",
      kind: "local",
      workspaceBinding: "automatic",
      summary: "A provider definition used by the memory plugin unit tests.",
      capabilities: [...capabilities],
      fields: options.fields ?? [],
    },
    sources: [
      {
        manifest: {
          apiVersion: COMPOSABLE_MEMORY_API_VERSION,
          kind: "source",
          typeId,
          packageName: options.packageName ?? "@decaf-ts/harness-memory-test",
          role,
          capabilities: [...capabilities],
          consistency: "exact-snapshot",
          routes,
          actions,
        },
        create(context): MemorySourceDriver {
          state.context = context;
          const facts: MemorySourceFacts = {
            sourceInstanceKey: context.sourceInstanceKey,
            sourceTypeId: typeId,
            role,
            availability: "ready",
            revision: "rev-1",
            capabilities: [...capabilities],
            routeIds: options.routeIds ?? routes.map((route) => route.id),
            actionIds: options.actionIds ?? actions.map((action) => action.id),
          };
          const driver: MemorySourceDriver = {
            async facts(request) {
              state.requests.facts.push(request);
              return facts;
            },
            async project(request) {
              state.requests.project.push(request);
              if (options.project) {
                return options.project(request, context);
              }
              return {
                fragments: request.includeProjection
                  ? [
                      {
                        id: `${context.sourceInstanceKey}/projection`,
                        sourceInstanceKey: context.sourceInstanceKey,
                        mode: request.mode,
                        text: `test projection ${request.mode}`,
                        revision: "rev-1",
                        provenance: { sourceTypeId: typeId },
                      },
                    ]
                  : [],
                readGrant: defaultGrant(context),
              };
            },
            async query(request) {
              state.requests.query.push(request);
              if (options.query) return options.query(request, context);
              const evidence: MemoryEvidence = {
                id: "evidence:test",
                viewId: request.view.id,
                routeId: request.route.id,
                sourceInstanceKey: context.sourceInstanceKey,
                observedAt: new Date().toISOString(),
                items: [],
                truncated: false,
              };
              return evidence;
            },
            async mutate(request) {
              state.requests.mutate.push(request);
              if (options.mutate) return options.mutate(request, context);
              const receipt: MemoryMutationReceipt = {
                id: "receipt:test",
                viewId: request.view.id,
                offerId: request.offer.id,
                sourceInstanceKey: context.sourceInstanceKey,
                status: "succeeded",
                completion: "committed",
                committedAt: new Date().toISOString(),
                revision: "rev-2",
              };
              return receipt;
            },
          };
          state.driver = driver;
          return driver;
        },
      },
    ],
  };

  return { definition, state };
}

export const SEEDED_ROUTE = TEST_ROUTE;
export const SEEDED_ACTION = TEST_ACTION;

export function actionOfferOf(
  view: {
    actionOffers: Array<MemoryActionOffer & { sourceInstanceKey: string }>;
  },
  sourceActionId = "mutate",
  sourceInstanceKey?: string
): MemoryActionOffer {
  const offer = view.actionOffers.find(
    (entry) =>
      entry.sourceActionId === sourceActionId &&
      (sourceInstanceKey === undefined ||
        entry.sourceInstanceKey === sourceInstanceKey)
  );
  if (!offer) throw new Error(`View does not offer action "${sourceActionId}"`);
  return offer;
}

export function routeOf(
  view: {
    routes: Array<{ sourceRouteId: string; id: string; sourceInstanceKey: string }>;
  },
  sourceRouteId = "search",
  sourceInstanceKey?: string
): { sourceRouteId: string; id: string; sourceInstanceKey: string } {
  const route = view.routes.find(
    (entry) =>
      entry.sourceRouteId === sourceRouteId &&
      (sourceInstanceKey === undefined ||
        entry.sourceInstanceKey === sourceInstanceKey)
  );
  if (!route) throw new Error(`View does not offer route "${sourceRouteId}"`);
  return route;
}

export type UnitContext = Context<any>;
