/**
 * @description Contribution-backed control adapter: derives and registers a dcp-1 surface for every plugin from the live contribution catalogue.
 * @summary Rebuilds inferred surfaces when contributions, controller routes or
 * catalogue revisions change, dispatches catalogue/form/action/command/tool/
 * skill/controller ops, publishes `catalog.changed` events, and unwinds every
 * surface and listener through one idempotent disposer.
 */
import {
  controlError,
  type ControlHandler,
  type ControlJsonSchema,
  type ControlSurfaceHandlers,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../../services/ControlService.js";
import { hostService, wrapHostError } from "../helpers.js";
import {
  cloneJson,
  closedObjectSchema,
  normalizeSchema,
  safeOpSegment,
  type DerivedPluginSurface,
  type JsonRecord,
  type OpPlan,
} from "./catalogue.js";
import {
  assertAllowedItem,
  buildDerivedSurface,
  mergeControlMetadata,
} from "./surface.js";
import {
  invokeControllerRoute,
  pluginControllerRoutes,
  resolveControllerRoutes,
  type HostControllerRoutesService,
} from "../controllers/routes.js";

/**
 * @description Host dependencies and overrides for the contribution provider
 * @summary Supplies the contribution registry, plugin loader, event bus,
 * bundle context, command dispatcher, tool/skill registries, UI bridge and the
 * optional controller-route service; any omitted dependency is resolved from
 * the decaf service container.
 * @interface ContributionProviderOptions
 * @category Control
 * @memberOf module:harness-control
 */
export interface ContributionProviderOptions {
  contributions?: any;
  loader?: any;
  bus?: any;
  context?: any;
  commandDispatcher?: any;
  toolRegistry?: any;
  skillRegistry?: any;
  uiBridge?: any;
  controllerRoutes?: HostControllerRoutesService;
}

interface RegisteredSurface {
  pluginId: string;
  surfaceId: string;
  signature: string;
  dispose: () => void;
  derived: DerivedPluginSurface;
}

const CATALOG_CHANNEL = "plugin.catalog";

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function asRecord(value: unknown): JsonRecord | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : undefined;
}

function ownershipKey(entry: any): string {
  const pluginId =
    asString(entry?.pluginId) ??
    asString(entry?.data?.pluginId) ??
    asString(entry?.data?.control?.pluginId);
  return pluginId ?? "harness";
}

function resolveContributions(options: ContributionProviderOptions): any | undefined {
  if (options.contributions) return options.contributions;
  const loader = options.loader ?? hostService<any>("harness-plugins");
  if (loader?.contributionRegistry) return loader.contributionRegistry;
  const contextContributions = options.context?.contributions;
  if (
    contextContributions &&
    typeof contextContributions.surfaces === "function" &&
    typeof contextContributions.contributions === "function"
  ) {
    return contextContributions;
  }
  return undefined;
}

function resolveLoader(options: ContributionProviderOptions): any | undefined {
  return options.loader ?? hostService<any>("harness-plugins");
}

function resolveCommandDispatcher(options: ContributionProviderOptions): any | undefined {
  if (options.commandDispatcher) return options.commandDispatcher;
  for (const key of [
    "harness-command-dispatcher",
    "harness-command-dispatch",
    "command-dispatcher",
  ]) {
    const candidate = hostService<any>(key);
    if (candidate && typeof candidate.dispatch === "function") return candidate;
  }
  const commands = hostService<any>("harness-commands");
  if (commands && typeof commands.dispatch === "function") return commands;
  return undefined;
}

function resolveToolSchemas(
  options: ContributionProviderOptions
): Record<string, ControlJsonSchema> {
  const registry = options.toolRegistry ?? hostService<any>("harness-tools");
  const schemas: Record<string, ControlJsonSchema> = {};
  if (!registry || typeof registry.list !== "function") return schemas;
  try {
    for (const definition of registry.list()) {
      const name = asString(definition?.name);
      if (!name) continue;
      const normalized = normalizeSchema(definition?.parameters);
      if (!normalized) continue;
      schemas[name] = normalized;
      for (const alias of definition?.aliases ?? []) {
        const aliasName = asString(alias);
        if (aliasName) schemas[aliasName] = normalized;
      }
    }
  } catch {
    // tool schemas are best effort; the closed schema still applies
  }
  return schemas;
}

function collectControlMetadata(
  loader: any,
  pluginId: string,
  contributions: JsonRecord[],
  surfaces: JsonRecord[]
): JsonRecord {
  const sources: JsonRecord[] = [];
  if (typeof loader?.pluginControlMetadata === "function") {
    try {
      const declared = loader.pluginControlMetadata(pluginId);
      if (declared) sources.push(declared);
    } catch {
      // ignore a loader that cannot answer synchronously
    }
  }
  for (const contribution of contributions) {
    const kind = asString(contribution.kind);
    if (kind !== "control" && kind !== "controlSurface" && kind !== "control-surface") {
      continue;
    }
    const data = asRecord(contribution.data);
    sources.push(data ? { ...contribution, ...data } : contribution);
  }
  for (const surface of surfaces) {
    const kind = asString(surface.surface) ?? asString(surface.kind);
    if (kind !== "control" && kind !== "control-surface") continue;
    const data = asRecord(surface.data);
    sources.push(data ? { ...surface, ...data } : surface);
  }
  return mergeControlMetadata(...sources);
}

function selectBucket(catalogue: JsonRecord, kind: string): unknown {
  const aliases: Record<string, string> = {
    "event-handler": "eventHandlers",
    eventHandlers: "eventHandlers",
    events: "eventHandlers",
    "llm-provider": "llmProviders",
    llmProvider: "llmProviders",
  };
  const key = aliases[kind] ?? kind;
  return (catalogue as JsonRecord)[key];
}

function findEntry(
  entries: JsonRecord[],
  ...needles: Array<string | undefined>
): JsonRecord | undefined {
  const values = needles.filter((entry): entry is string => Boolean(entry));
  if (!values.length) return undefined;
  for (const needle of values) {
    const match = entries.find(
      (entry) =>
        entry.id === needle ||
        entry.location === needle ||
        entry.path === needle ||
        entry.name === needle ||
        entry.component === needle
    );
    if (match) return match;
  }
  return undefined;
}

async function invokeUi(
  control: ControlService,
  options: ContributionProviderOptions,
  op: string,
  args: JsonRecord,
  context: JsonRecord
): Promise<unknown> {
  const handler =
    typeof (control as any).getUiHandler === "function"
      ? (control as any).getUiHandler(op)
      : undefined;
  if (typeof handler === "function") return handler(args, context);
  const bridge =
    options.uiBridge ?? hostService<any>("harness-control-ui-bridge");
  if (bridge && typeof bridge.invoke === "function") {
    return bridge.invoke(op, args, context);
  }
  throw controlError(
    "CAPABILITY_UNAVAILABLE",
    `${op} requires an attached UI`,
    { op, reason: "UI_NOT_ATTACHED" }
  );
}

async function invokeCommand(
  options: ContributionProviderOptions,
  commandId: string,
  args: JsonRecord
): Promise<unknown> {
  const dispatcher = resolveCommandDispatcher(options);
  if (!dispatcher) {
    throw controlError(
      "CAPABILITY_UNAVAILABLE",
      "the command dispatcher is unavailable",
      { service: "harness-command-dispatcher" }
    );
  }
  const request: JsonRecord = {};
  const sessionId = asString(args.sessionId);
  const taskId = asString(args.taskId);
  if (sessionId) request.sessionId = sessionId;
  if (taskId) request.taskId = taskId;
  const text =
    typeof args.args === "string"
      ? args.args
      : typeof args.input === "string"
        ? args.input
        : args.args !== undefined
          ? JSON.stringify(args.args)
          : "";
  if (text) request.args = text;
  if (typeof args.timeoutMs === "number") request.timeoutMs = args.timeoutMs;
  return dispatcher.dispatch(commandId, request);
}

async function invokeTool(
  options: ContributionProviderOptions,
  toolId: string,
  args: JsonRecord,
  toolArgs: JsonRecord
): Promise<unknown> {
  const registry = options.toolRegistry ?? hostService<any>("harness-tools");
  if (!registry || typeof registry.execute !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "the tool registry is unavailable", {
      service: "harness-tools",
    });
  }
  const sessionId = asString(args.sessionId);
  if (!sessionId) {
    throw controlError("VALIDATION", "tool.invoke requires a sessionId");
  }
  const limits: JsonRecord = { toolNames: [toolId] };
  if (typeof args.timeoutMs === "number") limits.timeoutMs = args.timeoutMs;
  const results = await registry.execute(
    sessionId,
    [
      {
        id: `control_${safeOpSegment(toolId)}_${Date.now()}`,
        name: toolId,
        args: toolArgs,
      },
    ],
    limits
  );
  const result = Array.isArray(results) ? results[0] : results;
  return {
    tool: toolId,
    sessionId,
    ...(asRecord(result) ?? { result }),
  };
}

async function invokeSkill(
  options: ContributionProviderOptions,
  skillId: string
): Promise<unknown> {
  const skills =
    options.skillRegistry ?? hostService<any>("harness-skills");
  if (!skills || typeof skills.load !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "the skill registry is unavailable", {
      service: "harness-skills",
    });
  }
  return skills.load(skillId);
}

async function dispatchPlan(
  control: ControlService,
  options: ContributionProviderOptions,
  plan: OpPlan,
  args: JsonRecord,
  context: JsonRecord,
  getDerived: () => DerivedPluginSurface
): Promise<unknown> {
  const derived = getDerived();
  switch (plan.handler) {
    case "catalogue": {
      const kind = asString(args.kind);
      if (!kind) return derived.catalogue;
      const items = selectBucket(derived.catalogue as unknown as JsonRecord, kind);
      if (!Array.isArray(items)) {
        throw controlError("VALIDATION", `unknown catalogue kind "${kind}"`);
      }
      return {
        plugin: derived.pluginId,
        surface: derived.surfaceId,
        catalogRevision: derived.catalogue.catalogRevision,
        kind,
        items,
        count: items.length,
      };
    }
    case "list": {
      const bucket = plan.bucket ?? "panels";
      if (bucket === "forms") return derived.forms;
      if (bucket === "actions") return derived.actions;
      return (
        (derived.catalogue as unknown as JsonRecord)[bucket] ?? []
      );
    }
    case "panel.open":
    case "panel.focus": {
      const requested =
        asString(args.contribution) ??
        asString(args.panel) ??
        asString(args.id) ??
        asString(context.target);
      const match = findEntry(derived.catalogue.panels, requested);
      const panelId = asString(match?.id) ?? requested;
      if (!panelId) {
        throw controlError("VALIDATION", `${plan.name} requires a panel or contribution id`);
      }
      const payload: JsonRecord = {
        panel: panelId,
        plugin: derived.pluginId,
        contribution: asString(match?.id) ?? panelId,
        ...(asString(match?.slot) ? { target: match?.slot } : {}),
        ...(args.data !== undefined ? { data: args.data } : {}),
      };
      return invokeUi(
        control,
        options,
        plan.handler,
        payload,
        context
      );
    }
    case "route.goto": {
      const requested =
        asString(args.contribution) ??
        asString(args.route) ??
        asString(args.path) ??
        asString(context.target);
      const match = findEntry(
        [...derived.catalogue.routes, ...derived.catalogue.pages],
        requested
      );
      const route =
        asString(args.path) ??
        asString(match?.path) ??
        asString(match?.location) ??
        asString(args.route);
      if (!route) {
        throw controlError("VALIDATION", "route.goto requires a route path or contribution id");
      }
      const payload: JsonRecord = {
        route,
        plugin: derived.pluginId,
        ...(asString(match?.id) ? { contribution: match?.id } : {}),
        ...(args.queryParams !== undefined ? { queryParams: args.queryParams } : {}),
      };
      return invokeUi(control, options, "route.goto", payload, context);
    }
    case "form.fill":
    case "form.submit": {
      const formId = asString(args.form);
      if (!formId) throw controlError("VALIDATION", `${plan.name} requires a form id`);
      const form = derived.forms.find((entry) => entry.id === formId);
      if (!form) {
        throw controlError("NOT_FOUND", `form "${formId}" is not contributed by plugin ${derived.pluginId}`, {
          plugin: derived.pluginId,
          form: formId,
        });
      }
      const payload: JsonRecord = {
        plugin: derived.pluginId,
        contribution: form.id,
        form: form.id,
        fields: form.fields,
        schema: form.schema,
        ...(args.values !== undefined ? { values: args.values } : {}),
        ...(args.submit !== undefined ? { submit: args.submit } : {}),
        ...(form.action ? { action: form.action } : {}),
      };
      return invokeUi(
        control,
        options,
        plan.handler === "form.fill" ? "ui.form.fill" : "ui.form.submit",
        payload,
        context
      );
    }
    case "action.trigger": {
      const actionId = plan.target ?? asString(args.action) ?? asString(args.id);
      if (!actionId) throw controlError("VALIDATION", "action.trigger requires an action id");
      assertAllowedItem(derived, "action", actionId);
      const action = derived.actions.find((entry) => entry.id === actionId);
      if (!action) {
        throw controlError("NOT_FOUND", `action "${actionId}" is not contributed by plugin ${derived.pluginId}`, {
          plugin: derived.pluginId,
          action: actionId,
        });
      }
      const commandId = asString(action.commandId) ?? asString(action.command);
      if (commandId) {
        assertAllowedItem(derived, "command", commandId);
        return invokeCommand(options, commandId, {
          ...args,
          ...(typeof args.args === "object" && args.args !== null
            ? { args: JSON.stringify(args.args) }
            : {}),
        });
      }
      return invokeUi(
        control,
        options,
        "ui.action.trigger",
        {
          plugin: derived.pluginId,
          contribution: action.id,
          action: action.id,
          ...(args.args !== undefined ? { args: args.args } : {}),
        },
        context
      );
    }
    case "command.invoke": {
      const commandId = plan.target ?? asString(args.command);
      if (!commandId) throw controlError("VALIDATION", "command.invoke requires a command id");
      assertAllowedItem(derived, "command", commandId);
      return invokeCommand(options, commandId, args);
    }
    case "tool.invoke": {
      const toolId = plan.target ?? asString(args.tool);
      if (!toolId) throw controlError("VALIDATION", "tool.invoke requires a tool id");
      assertAllowedItem(derived, "tool", toolId);
      const toolArgs = plan.target
        ? args
        : asRecord(args.args) ?? {};
      return invokeTool(options, toolId, args, toolArgs);
    }
    case "skill.invoke": {
      const skillId = plan.target ?? asString(args.skill);
      if (!skillId) throw controlError("VALIDATION", "skill.invoke requires a skill id");
      assertAllowedItem(derived, "skill", skillId);
      return invokeSkill(options, skillId);
    }
    case "controller.invoke": {
      const routeId = plan.routeId;
      const route = (derived.controllerRoutes ?? []).find(
        (entry) => entry.routeId === routeId
      );
      if (!route) {
        throw controlError(
          "CAPABILITY_UNAVAILABLE",
          `controller route "${routeId ?? plan.name}" is unavailable`,
          { route: routeId ?? plan.name }
        );
      }
      const router = resolveControllerRoutes(options.controllerRoutes);
      if (!router) {
        throw controlError(
          "CAPABILITY_UNAVAILABLE",
          "the controller route registry is unavailable",
          { service: "harness-controller-routes" }
        );
      }
      return invokeControllerRoute(router, route, args, context);
    }
    default:
      throw controlError("INTERNAL", `unsupported contribution handler ${plan.handler}`);
  }
}

function createHandlers(
  control: ControlService,
  options: ContributionProviderOptions,
  initial: DerivedPluginSurface,
  getDerived: () => DerivedPluginSurface
): ControlSurfaceHandlers {
  const ops: Record<string, ControlHandler> = {};
  for (const plan of Object.values(initial.plans)) {
    ops[plan.name] = async (args, context) => {
      try {
        return await dispatchPlan(
          control,
          options,
          plan,
          (args ?? {}) as JsonRecord,
          (context ?? {}) as JsonRecord,
          getDerived
        );
      } catch (error) {
        wrapHostError(error);
      }
    };
  }
  const events: Record<string, (payload: unknown) => unknown> = {};
  for (const name of Object.keys(initial.descriptor.events ?? {})) {
    events[name] = () => undefined;
  }
  return {
    ops,
    queries: {},
    events,
  };
}

/**
 * @description Registers inferred control surfaces for every contribution-owning plugin
 * @summary Builds and reconciles one inferred surface per plugin (contributions,
 * surfaces, LLM providers, settings sections, tool schemas and exposed plugin
 * controller routes) whenever the contribution catalogue or controller routes
 * change. Registers through `registerInferredSurface` when available so explicit
 * surfaces with the same id merge (explicit ops win collisions), otherwise
 * through `registerSurface`. Publishes `catalog.changed` for changed surfaces
 * and returns one idempotent disposer that removes listeners and every surface.
 * @param {ControlService} control - the control service receiving the surfaces.
 * @param {ContributionProviderOptions} [options={}] - host dependencies and overrides.
 * @return {function(): void} an idempotent disposer that removes all registrations.
 * @function registerContributionProvider
 * @category Control
 * @memberOf module:harness-control
 */
export function registerContributionProvider(
  control: ControlService,
  options: ContributionProviderOptions = {}
): () => void {
  const registrations = new Map<string, RegisteredSurface>();
  let disposed = false;

  const sync = (change?: any): void => {
    if (disposed) return;
    const registry = resolveContributions(options);
    if (!registry) return;
    const loader = resolveLoader(options);
    const allContributions: JsonRecord[] =
      typeof registry.contributions === "function"
        ? registry.contributions() ?? []
        : ["panel", "page", "flow", "theme", "locale", "generator", "command", "settingsSection"]
            .flatMap((kind) =>
              typeof registry.contributionsOfKind === "function"
                ? registry.contributionsOfKind(kind) ?? []
                : []
            );
    const allSurfaces: JsonRecord[] =
      typeof registry.surfaces === "function" ? registry.surfaces() ?? [] : [];
    const allLlmProviders: JsonRecord[] =
      typeof registry.llmProviders === "function" ? registry.llmProviders() ?? [] : [];
    const settingsSections: JsonRecord[] =
      typeof loader?.settingsSections === "function"
        ? loader.settingsSections() ?? []
        : [];
    const commandEntries: JsonRecord[] =
      typeof loader?.commands?.entries === "function"
        ? loader.commands.entries() ?? []
        : [];
    const toolSchemas = resolveToolSchemas(options);
    const revision =
      typeof registry.catalogRevision === "number"
        ? registry.catalogRevision
        : typeof change?.rev === "number"
          ? change.rev
          : 0;

    const pluginIds = new Set<string>();
    for (const entry of allContributions) pluginIds.add(ownershipKey(entry));
    for (const entry of allSurfaces) pluginIds.add(ownershipKey(entry));
    for (const entry of allLlmProviders) pluginIds.add(ownershipKey(entry));
    if (typeof loader?.enabledPluginIds === "function") {
      try {
        for (const id of loader.enabledPluginIds() ?? []) {
          const pluginId = asString(id);
          if (pluginId) pluginIds.add(pluginId);
        }
      } catch {
        // enabled ids are optional; catalogue owners still work
      }
    }

    const desired = new Map<string, DerivedPluginSurface>();
    const seenSurfaces = new Set<string>();
    for (const pluginId of [...pluginIds].sort()) {
      const contributions = allContributions.filter(
        (entry) => ownershipKey(entry) === pluginId
      );
      const surfaces = allSurfaces.filter(
        (entry) => ownershipKey(entry) === pluginId
      );
      const llmProviders = allLlmProviders.filter(
        (entry) => ownershipKey(entry) === pluginId
      );
      const sections = settingsSections.filter(
        (entry) =>
          !asString(entry.pluginId) || asString(entry.pluginId) === pluginId
      );
      const commands = commandEntries.filter((entry) => {
        const owner = asString(entry.pluginId);
        return pluginId === "harness" ? !owner : owner === pluginId;
      });
      const metadata = collectControlMetadata(
        loader,
        pluginId,
        contributions,
        surfaces
      );
      const routes = pluginControllerRoutes(
        resolveControllerRoutes(options.controllerRoutes),
        pluginId
      );
      const derived = buildDerivedSurface({
        pluginId,
        contributions,
        surfaces,
        llmProviders,
        settingsSections: sections,
        commandEntries: commands,
        toolSchemas,
        controllerRoutes: routes,
        metadata,
        catalogRevision: revision,
      });
      if (!derived) continue;
      if (seenSurfaces.has(derived.surfaceId)) continue;
      seenSurfaces.add(derived.surfaceId);
      desired.set(pluginId, derived);
    }

    let changed = false;
    for (const [pluginId, registered] of [...registrations]) {
      const next = desired.get(pluginId);
      if (
        !next ||
        next.surfaceId !== registered.surfaceId ||
        JSON.stringify(next.descriptor) !== registered.signature
      ) {
        try {
          registered.dispose();
        } catch {
          // keep reconciling
        }
        registrations.delete(pluginId);
        changed = true;
      } else {
        registered.derived = next;
      }
    }
    for (const [pluginId, derived] of desired) {
      if (registrations.has(pluginId)) continue;
      const signature = JSON.stringify(derived.descriptor);
      const holder: { entry?: RegisteredSurface } = {};
      const handlers = createHandlers(
        control,
        options,
        derived,
        () => holder.entry?.derived ?? derived
      );
      let dispose: () => void;
      try {
        dispose =
          typeof (control as any).registerInferredSurface === "function"
            ? (control as any).registerInferredSurface(
                pluginId,
                derived.descriptor,
                handlers
              )
            : control.registerSurface(derived.descriptor, handlers);
      } catch {
        // a plugin surface with an invalid descriptor stays closed
        continue;
      }
      const entry: RegisteredSurface = {
        pluginId,
        surfaceId: derived.surfaceId,
        signature,
        dispose,
        derived,
      };
      holder.entry = entry;
      registrations.set(pluginId, entry);
      changed = true;
    }

    if (change || changed) {
      const publishedAt = new Date().toISOString();
      for (const entry of registrations.values()) {
        if (typeof (control as any).publishEvent !== "function") break;
        try {
          (control as any).publishEvent(
            entry.surfaceId,
            "catalog.changed",
            {
              plugin: entry.pluginId,
              surface: entry.surfaceId,
              revision,
              ...(change?.ids ? { ids: cloneJson(change.ids) } : {}),
              timestamp: publishedAt,
            },
            entry.pluginId
          );
        } catch {
          // event publication is best effort
        }
      }
    }
  };

  let unsubscribe: (() => void) | undefined;
  let unsubscribeBus: (() => void) | undefined;
  let unsubscribeRoutes: (() => void) | undefined;
  const registry = resolveContributions(options);
  if (registry && typeof registry.onChange === "function") {
    try {
      unsubscribe = registry.onChange((change: any) => sync(change));
    } catch {
      unsubscribe = undefined;
    }
  }
  const routeService = resolveControllerRoutes(options.controllerRoutes);
  if (routeService && typeof routeService.onChange === "function") {
    try {
      unsubscribeRoutes = routeService.onChange(() => sync());
    } catch {
      unsubscribeRoutes = undefined;
    }
  }
  if (!unsubscribe) {
    const bus = options.bus ?? options.context?.bus;
    if (bus && typeof bus.register === "function") {
      try {
        unsubscribeBus = bus.register(CATALOG_CHANNEL, "emit", () =>
          sync()
        );
      } catch {
        unsubscribeBus = undefined;
      }
    }
  }
  sync();
  if (!unsubscribe && !unsubscribeBus) {
    const rerun = resolveContributions(options);
    if (rerun && typeof rerun.onChange === "function") {
      try {
        unsubscribe = rerun.onChange((change: any) => sync(change));
      } catch {
        unsubscribe = undefined;
      }
    }
  }

  return () => {
    if (disposed) return;
    disposed = true;
    try {
      unsubscribe?.();
    } catch {
      // keep disposing
    }
    try {
      unsubscribeBus?.();
    } catch {
      // keep disposing
    }
    try {
      unsubscribeRoutes?.();
    } catch {
      // keep disposing
    }
    for (const entry of [...registrations.values()]) {
      try {
        entry.dispose();
      } catch {
        // keep unwinding
      }
    }
    registrations.clear();
  };
}

/**
 * @description Re-exported closed object schema helper from the catalogue module
 * @typedef {function} closedObjectSchema
 * @category Control
 * @memberOf module:harness-control
 */
export { closedObjectSchema };
