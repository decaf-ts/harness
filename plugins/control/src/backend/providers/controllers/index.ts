/**
 * @description Generic controller-route backed control surfaces for harness core domains.
 * @summary Groups the harness core controller routes from `harness-controller-routes`
 * into domain surfaces (`project`, `workspace`, `session`, `plugin`, ...), builds
 * closed op descriptors and handlers for each route, and reconciles them live as
 * routes change.
 */
import {
  type ControlHandler,
  type ControlOpDescriptor,
  type ControlQueryDescriptor,
  type ControlSurfaceDescriptor,
  type ControlSurfaceHandlers,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../../services/ControlService.js";
import { safeOpSegment, type JsonRecord } from "../contributions/catalogue.js";
import { wrapHostError } from "../helpers.js";
import {
  invokeControllerRoute,
  pluginControllerRoutes,
  resolveControllerRoutes,
  routeArgsSchema,
  routeIsRead,
  routeOpName,
  routePolicyTags,
  type HostControllerRoute,
  type HostControllerRoutesService,
} from "./routes.js";

const CORE_SURFACE_BY_CONTROLLER: Record<string, string> = {
  ProjectController: "project",
  WorkspaceController: "workspace",
  WorkspaceFilesController: "files",
  SessionsController: "session",
  SessionInfoController: "session",
  SettingsController: "settings",
  InteractionsController: "inbox",
  ApprovalsController: "approval",
  AgenticRunController: "agent",
  SkillsController: "skill",
  AiController: "ai",
  BudgetController: "budget",
  CostController: "usage",
  PluginsController: "plugin",
  AttachmentController: "attachment",
  BoardController: "board",
  EvalsController: "eval",
  IntegrationsController: "integration",
  ScopingController: "scoping",
  CredentialsController: "credential",
  AgentHierarchyController: "hierarchy",
  RunnerController: "runner",
  JobsController: "job",
  BrandingController: "branding",
  HarnessHomeController: "harness-home",
  CommandsController: "command",
  TaskController: "task",
  WorkflowController: "workflow",
};

const SURFACE_TITLES: Record<string, string> = {
  project: "Projects",
  workspace: "Workspaces",
  session: "Sessions",
  settings: "Settings",
  inbox: "Inbox",
  approval: "Approvals",
  agent: "Agents and runs",
  skill: "Skills",
  ai: "AI routing",
  budget: "Budget",
  usage: "Usage and cost",
  plugin: "Plugins",
  attachment: "Attachments",
  files: "Workspace files",
  board: "Board",
  eval: "Evals",
  integration: "Integrations",
  scoping: "Scoping",
  credential: "Credentials",
  hierarchy: "Hierarchies",
  runner: "Runners",
  job: "Jobs",
  branding: "Branding",
  "harness-home": "Harness home",
  command: "Commands",
  task: "Tasks",
  workflow: "Workflows",
};

function surfaceForController(controller: string): string {
  const mapped = CORE_SURFACE_BY_CONTROLLER[controller];
  if (mapped) return mapped;
  const base = controller.replace(/Controller$/, "");
  const segment = safeOpSegment(base);
  return segment.endsWith("s") && segment.length > 3
    ? segment.slice(0, -1)
    : segment;
}

function controllerSegment(controller: string): string {
  return routeOpName(controller.replace(/Controller$/, ""));
}

const CORE_OP_ALIASES: Record<string, Record<string, string[]>> = {
  AgenticRunController: { start: ["create"] },
  SessionsController: {
    get: ["detail"],
    rename: ["update", "patch"],
    deleteSession: ["delete"],
    cancelTurn: ["cancel"],
  },
  WorkspaceController: {
    rename: ["update"],
    remove: ["delete"],
    indexWorkspace: ["index"],
  },
};

const GENERIC_OP_ALIASES: Record<string, string[]> = {
  remove: ["delete"],
};

function routeAliases(route: HostControllerRoute): string[] {
  const named = CORE_OP_ALIASES[route.controller]?.[route.handler] ?? [];
  const generic = GENERIC_OP_ALIASES[route.handler] ?? [];
  return [...new Set([...named, ...generic])];
}

interface SurfacePlan {
  surface: string;
  ops: Record<string, ControlOpDescriptor>;
  queries: Record<string, ControlQueryDescriptor>;
  handlers: ControlSurfaceHandlers;
  signature: string;
  routes: Array<{ opName: string; route: HostControllerRoute }>;
}

function buildSurfacePlan(
  surface: string,
  routes: HostControllerRoute[],
  router: HostControllerRoutesService
): SurfacePlan {
  const ops: Record<string, ControlOpDescriptor> = {};
  const queries: Record<string, ControlQueryDescriptor> = {};
  const opHandlers: Record<string, ControlHandler> = {};
  const queryHandlers: Record<string, ControlHandler> = {};
  const used = new Set<string>();
  const entries: Array<{ opName: string; route: HostControllerRoute }> = [];
  const sorted = [...routes].sort(
    (left, right) =>
      left.path.localeCompare(right.path) ||
      left.method.localeCompare(right.method) ||
      left.handler.localeCompare(right.handler)
  );
  const addEntry = (route: HostControllerRoute, segments: string[]): void => {
    for (const segment of segments) {
      let opName = `${surface}.${segment}`;
      if (used.has(opName)) {
        opName = `${surface}.${controllerSegment(route.controller)}.${segment}`;
      }
      let suffix = 2;
      const base = opName;
      while (used.has(opName)) {
        opName = `${base}-${suffix}`;
        suffix += 1;
      }
      used.add(opName);
      entries.push({ opName, route });
      const args = routeArgsSchema(route);
      const read = routeIsRead(route);
      const policyTags = routePolicyTags(route);
      const summary = `${route.method} ${route.path} (${route.controller}.${route.handler})`;
      const backing = {
        type: "provider" as const,
        provider: "harness-controller-routes",
      };
      const handler: ControlHandler = async (rawArgs, context) => {
        try {
          return await invokeControllerRoute(
            router,
            route,
            (rawArgs ?? {}) as JsonRecord,
            (context ?? {}) as JsonRecord
          );
        } catch (error) {
          return wrapHostError(error);
        }
      };
      opHandlers[opName] = handler;
      if (read) {
        const descriptor: ControlOpDescriptor = {
          kind: "query",
          risk: "read",
          tier: "read",
          version: 1,
          summary,
          args,
          backing,
          ...(policyTags.length ? { tags: policyTags } : {}),
        };
        ops[opName] = descriptor;
        queries[opName] = {
          version: 1,
          summary,
          risk: "read",
          tier: "read",
          args,
          backing,
          ...(policyTags.length ? { tags: policyTags } : {}),
        };
        queryHandlers[opName] = handler;
      } else {
        ops[opName] = {
          kind: "execute",
          risk: "guarded",
          tier: "admin",
          version: 1,
          summary,
          args,
          requiresApproval: true,
          backing,
          ...(policyTags.length ? { tags: policyTags } : {}),
        };
      }
    }
  };
  for (const route of sorted) {
    addEntry(route, [routeOpName(route.handler), ...routeAliases(route)]);
  }
  const descriptor: ControlSurfaceDescriptor = {
    id: surface,
    title: SURFACE_TITLES[surface] ?? `${surface} domain`,
    version: 1,
    provider: "harness-controller-routes",
    tags: ["control", "harness", "core", `domain:${surface}`],
    ops,
    ...(Object.keys(queries).length ? { queries } : {}),
  };
  return {
    surface,
    ops,
    queries,
    handlers: {
      ops: opHandlers,
      queries: queryHandlers,
      events: {},
    },
    signature: JSON.stringify(descriptor),
    routes: entries,
  };
}

interface RegisteredDomain {
  signature: string;
  dispose: () => void;
}

/**
 * @description Registers the generic controller-route backed core domain surfaces
 * @summary Reads every invokable route of the harness core controllers from the
 * `harness-controller-routes` host service, groups them by domain surface
 * (`project`, `workspace`, `session`, `credential`, `skill`, `plugin`, ...), and
 * registers each as an inferred `harness` surface that merges into existing
 * built-in surfaces (explicit ops win collisions). Reads are `risk: read`,
 * `tier: read`; every mutation defaults fail-closed to `risk: guarded`,
 * `tier: admin`, `requiresApproval: true`. Human-only approval/interaction
 * answers are never exposed, protected settings keys are refused, and
 * credential results are redacted. Returns one idempotent disposer.
 * @param {ControlService} control - the control service receiving the surfaces.
 * @param {HostControllerRoutesService} [routes] - optional route service override.
 * @return {Function} an idempotent disposer that unregisters every domain surface.
 * @function registerControllerRouteProvider
 * @category Control
 * @memberOf module:harness-control
 */
export function registerControllerRouteProvider(
  control: ControlService,
  routes?: HostControllerRoutesService
): () => void {
  const registered = new Map<string, RegisteredDomain>();
  let disposed = false;
  const resolve = (): HostControllerRoutesService | undefined =>
    resolveControllerRoutes(routes);

  const sync = (): void => {
    if (disposed) return;
    const router = resolve();
    if (!router) return;
    let all: HostControllerRoute[];
    try {
      all = pluginControllerRoutes(router, "harness");
    } catch {
      all = [];
    }
    const grouped = new Map<string, HostControllerRoute[]>();
    for (const route of all) {
      const surface = surfaceForController(route.controller);
      const bucket = grouped.get(surface) ?? [];
      bucket.push(route);
      grouped.set(surface, bucket);
    }
    const desired = new Map<string, SurfacePlan>();
    for (const [surface, surfaceRoutes] of grouped) {
      desired.set(surface, buildSurfacePlan(surface, surfaceRoutes, router));
    }
    for (const [surface, current] of [...registered]) {
      const next = desired.get(surface);
      if (!next || next.signature !== current.signature) {
        try {
          current.dispose();
        } catch {
          // keep reconciling
        }
        registered.delete(surface);
      }
    }
    for (const [surface, plan] of desired) {
      if (registered.has(surface)) continue;
      const descriptor: ControlSurfaceDescriptor = {
        id: surface,
        title: SURFACE_TITLES[surface] ?? `${surface} domain`,
        version: 1,
        provider: "harness-controller-routes",
        tags: ["control", "harness", "core", `domain:${surface}`],
        ops: plan.ops,
        ...(Object.keys(plan.queries).length ? { queries: plan.queries } : {}),
      };
      let dispose: () => void;
      try {
        dispose =
          typeof (control as any).registerInferredSurface === "function"
            ? (control as any).registerInferredSurface(
                "harness",
                descriptor,
                plan.handlers
              )
            : control.registerSurface(descriptor, plan.handlers);
      } catch (error) {
        if (error && typeof error === "object") continue;
        continue;
      }
      registered.set(surface, { signature: plan.signature, dispose });
    }
  };

  let unsubscribe: (() => void) | undefined;
  const router = resolve();
  if (router && typeof router.onChange === "function") {
    unsubscribe = router.onChange(() => sync());
  }
  sync();
  let disposedOnce = false;
  return () => {
    if (disposedOnce) return;
    disposedOnce = true;
    disposed = true;
    try {
      unsubscribe?.();
    } catch {
      // keep unwinding
    }
    for (const entry of [...registered.values()]) {
      try {
        entry.dispose();
      } catch {
        // keep unwinding
      }
    }
    registered.clear();
  };
}

/**
 * @description Re-exported controller-route contracts consumed by control providers
 * @typedef HostControllerRoute
 * @category Control
 * @memberOf module:harness-control
 */
export type { HostControllerRoute, HostControllerRoutesService };
