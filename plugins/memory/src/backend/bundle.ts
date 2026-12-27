import "reflect-metadata";
import { expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { MemoryEnvironment } from "../shared/config";
import type {
  ComposableMemoryView,
  MemoryBundleContext,
  MemoryHarnessBundle,
  MemoryPromptAssembly,
  MemorySnapshot,
  MemoryStepPrePayload,
} from "../shared/contracts";
import {
  MEMORY_ROUTING_GUIDANCE,
  MEMORY_SNAPSHOT_GUIDANCE,
} from "../shared/defaults";
import { MemoryEntry } from "../shared/models/MemoryEntry";
import { MemorySkillAlias } from "../shared/models/MemorySkillAlias";
import { MemorySkillVersion } from "../shared/models/MemorySkillVersion";
import { createLocalProviderDefinition } from "./providers/local";
import { MemoryCustomSkillRootProvider } from "./skill/MemoryCustomSkillRootProvider";
import { MemorySkillProvider } from "./skill/MemorySkillProvider";
import { MemorySkillController } from "./http/MemorySkillController";
import { MemorySettingsController } from "./http/MemorySettingsController";
import { MemorySettings, type MemorySettingsData } from "../shared/models/MemorySettings";
import { MemorySettingsService } from "./services/MemorySettingsService";
import { LayeredMemoryService } from "./services/LayeredMemoryService";
import { MemoryProviderRegistryService } from "./services/MemoryProviderRegistryService";
import { MemorySkillLedgerService } from "./services/MemorySkillLedgerService";
import { MemorySkillLifecycleService } from "./services/MemorySkillLifecycleService";
import { MemorySnapshotService } from "./services/MemorySnapshotService";
import { MemoryStrategyService } from "./services/MemoryStrategyService";
import { MemoryViewService } from "./services/MemoryViewService";
import { MemoryViewActionTool } from "./tools/view-action.tool";
import { MemoryViewRouteTool } from "./tools/view-route.tool";

void LayeredMemoryService;
void MemoryProviderRegistryService;
void MemorySkillLedgerService;
void MemorySkillLifecycleService;
void MemorySnapshotService;
void MemoryStrategyService;
void MemoryViewService;
void MemorySettingsService;
// The service validates and merges every write: no generated route. Applied here, as `shared/` cannot import for-nest.
expose("never")(MemorySettings);

/**
 * @description Logger scoped to the memory plugin loader
 */
const log = Logging.for("HarnessMemoryPlugin");

/**
 * @description Prompt-section name for snapshot-history guidance
 * @const
 */
const SNAPSHOT_SECTION = "mnemon:snapshot-history";
/**
 * @description Prompt-section name for routing guidance
 * @const
 */
const ROUTING_SECTION = "mnemon:routing";
/**
 * @description Prompt-section name for trusted strategy guidance
 * @const
 */
const STRATEGY_SECTION = "mnemon:strategy";
/**
 * @description Prompt-section name for rendered runtime memory
 * @const
 */
const SNAPSHOT_CONTEXT_SECTION = "mnemon:runtime-memory";
/**
 * @description Prompt-section name for the rendered View
 * @const
 */
const VIEW_SECTION = "mnemon:view";

/**
 * @description Join non-empty prompt sections into a system prompt
 * @param {Object} sections - sections to join.
 * @returns {string} the joined system prompt.
 */
function renderSections(
  sections: MemoryPromptAssembly["sections"]
): string {
  return sections
    .map((section) => section.text)
    .filter((text) => text.trim() !== "")
    .join("\n\n");
}

/**
 * @description Remove sections the memory bundle owns from an incoming assembly
 * @summary Strips previous memory sections so a re-run of `agent/pre-step` in the
 * same turn cannot duplicate strategy, snapshot, or View text.
 * @param {MemoryPromptAssembly} assembly - incoming assembly.
 * @returns {Object} sections without memory-owned entries.
 */
function withoutMemorySections(
  assembly: MemoryPromptAssembly
): MemoryPromptAssembly["sections"] {
  const owned = new Set([
    SNAPSHOT_CONTEXT_SECTION,
    VIEW_SECTION,
    STRATEGY_SECTION,
  ]);
  return assembly.sections.filter((section) => !owned.has(section.name));
}

const MEMORY_PROMPT_SECTIONS = new Set([
  SNAPSHOT_SECTION,
  ROUTING_SECTION,
  SNAPSHOT_CONTEXT_SECTION,
  VIEW_SECTION,
  STRATEGY_SECTION,
]);

const MEMORY_TOOL_NAMES = new Set(["mnemon_view_route", "mnemon_view_action"]);

/**
 * @description Per-turn cache of composed memory
 * @interface TurnMemory
 */
interface TurnMemory {
  /** Turn the cache entry belongs to. */
  turnId: string;
  /** View composed for the turn. */
  view?: ComposableMemoryView;
  /** Snapshot built for the turn. */
  snapshot?: MemorySnapshot;
}

/**
 * @description Harness bundle that registers the memory plugin
 * @summary Loaded through `PluginLoaderService` from the
 * `decaf.plugin` manifest. When `MemoryEnvironment.memory.enabled` is
 * true it registers the {@link MemoryEntry} model, the built-in local provider,
 * View and snapshot configuration, the guidance prompt sections, the
 * `agent/pre-step` waterfall handler that assembles memory into the prompt, the
 * two model tools, and the memory-backed skill provider. Every registration is
 * pushed through `ctx.effect`, so unloading reverses all of them. A failure in
 * prompt assembly is logged and the turn continues without memory.
 * @const memoryBundle
 * @type {MemoryHarnessBundle}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const memoryBundle: MemoryHarnessBundle = {
  name: "memory",
  registerAlways(ctx: MemoryBundleContext): void {
    ctx.effect(ctx.registerModel(MemorySettings, { always: true }));
    if (ctx.registerController) ctx.effect(ctx.registerController(MemorySettingsController, { always: true }));
  },
  async register(ctx: MemoryBundleContext): Promise<void> {
    const config = MemoryEnvironment.memory;
    ctx.effect(ctx.registerModel(MemorySettings));
    if (!config.enabled) {
      log.info("Memory plugin is disabled by configuration");
      return;
    }
    const memory = Service.get<LayeredMemoryService>("harness-memory");
    const providers = Service.get<MemoryProviderRegistryService>(
      "harness-memory-providers"
    );
    const views = Service.get<MemoryViewService>("harness-memory-views");
    const snapshots = Service.get<MemorySnapshotService>(
      "harness-memory-snapshots"
    );

    const store = Service.get<MemorySettingsService>("harness-memory-settings");
    const lifecycle = Service.get<MemorySkillLifecycleService>("harness-memory-skill-lifecycle");
    const first = await store.get(ctx.context);
    ctx.effect(ctx.registerModel(MemoryEntry));
    if (first.skillsEnabled) {
      ctx.effect(ctx.registerModel(MemorySkillVersion));
      ctx.effect(ctx.registerModel(MemorySkillAlias));
    }
    ctx.effect(
      providers.registerProvider(createLocalProviderDefinition(memory))
    );
    if (config.prompts.snapshotHistory) {
      ctx.effect(
        ctx.prompts.section(
          {
            name: SNAPSHOT_SECTION,
            description:
              "Explains that memory snapshots are complete chronological projections and how to interpret them.",
            order: 140,
            interpolate: false,
            text: MEMORY_SNAPSHOT_GUIDANCE,
          },
          ctx.context
        )
      );
    }
    if (config.prompts.routing) {
      ctx.effect(
        ctx.prompts.section(
          {
            name: ROUTING_SECTION,
            description:
              "Guides the model to use only memory routes and actions offered by the current Mnemon View.",
            order: 150,
            interpolate: false,
            text: MEMORY_ROUTING_GUIDANCE,
          },
          ctx.context
        )
      );
    }

    const disposers: Array<() => void> = [];
    const keep = (disposer: () => void): void => {
      disposers.push(disposer);
    };
    const remove = (): void => disposers.splice(0).reverse().forEach((dispose) => dispose());
    /** Everything a saved setting changes; run again on each save. */
    const apply = (settings: MemorySettingsData): void => {
      remove();
      lifecycle.configure(settings.skillsEvolution);
      views.configure(
        {
          scenario: config.view.scenario,
          budget: {
            maxProjectionCharacters: settings.maxProjectionCharacters,
            maxRoutes: config.view.maxRoutes,
            maxActions: config.view.maxActions,
            maxEvidenceResults: config.view.maxEvidenceResults,
            maxEvidenceCharacters: config.view.maxEvidenceCharacters,
          },
        },
        ctx.context
      );
      snapshots.configure(
        {
          maxCharacters: settings.maxSnapshotCharacters,
          working: settings.workingEnabled,
          project: settings.projectEnabled,
          crossSession: settings.crossSessionEnabled,
        },
        ctx.context
      );

      const turnMemory = new Map<string, TurnMemory>();
      if (settings.viewEnabled || settings.snapshotEnabled) {
        /**
         * @description Assemble memory into the prompt on `agent/pre-step`
         * @summary Composes a View and builds a snapshot once per turn, caches
         * them by session and turn id, appends the trusted strategy guidance, the
         * rendered snapshot and the rendered View as quoted sections, and rewrites
         * the system prompt. Composition is skipped on later steps of the same
         * turn. Any failure is logged and the original payload is returned so the
         * turn continues without memory.
         * @param {MemoryStepPrePayload} payload - incoming step payload.
         * @returns {Promise<MemoryStepPrePayload>} the updated payload.
         * @mermaid
         * sequenceDiagram
         *   autonumber
         *   participant B as agent/pre-step
         *   participant H as memory handler
         *   participant V as MemoryViewService
         *   participant S as MemorySnapshotService
         *   participant A as Prompt assembly
         *   B->>H: MemoryStepPrePayload
         *   activate H
         *   alt first step of the turn
         *     H->>V: compose(scope)
         *     V-->>H: ComposableMemoryView
         *     H->>S: build(sessionId)
         *     S-->>H: MemorySnapshot
         *     H->>H: cache by session and turn
         *   end
         *   H->>A: drop memory-owned sections
         *   H->>A: append strategy, snapshot, View (quoted)
         *   H-->>B: updated payload
         *   deactivate H
         */
        const handler = async (
          payload: MemoryStepPrePayload
        ): Promise<MemoryStepPrePayload> => {
          try {
            if (!payload || !payload.assembly || !payload.sessionId) {
              return payload;
            }
            if (payload.useMemory === false) {
              const sections = payload.assembly.sections.filter(
                (section) => !MEMORY_PROMPT_SECTIONS.has(section.name)
              );
              const tools = (payload.assembly.tools ?? []).filter(
                (tool) =>
                  !MEMORY_TOOL_NAMES.has(String((tool as { name?: unknown })?.name ?? ""))
              );
              return {
                ...payload,
                assembly: {
                  ...payload.assembly,
                  sections,
                  tools,
                  system: renderSections(sections),
                },
              };
            }
            let cached = turnMemory.get(payload.sessionId);
            if (!cached || cached.turnId !== payload.turnId) {
              const scope = {
                sessionId: payload.sessionId,
                agentId: payload.agentId,
              };
              cached = {
                turnId: payload.turnId,
                ...(settings.viewEnabled
                  ? { view: await views.compose(scope, ctx.context) }
                  : {}),
                ...(settings.snapshotEnabled
                  ? { snapshot: await snapshots.build(payload.sessionId, ctx.context) }
                  : {}),
              };
              turnMemory.set(payload.sessionId, cached);
            }
            const sections = withoutMemorySections(payload.assembly).slice();
            if (cached.view?.guidance?.system) {
              sections.push({
                name: STRATEGY_SECTION,
                text: cached.view.guidance.system,
                interpolate: false,
              });
            }
            if (cached.snapshot) {
              sections.push({
                name: SNAPSHOT_CONTEXT_SECTION,
                text: snapshots.render(cached.snapshot, ctx.context),
                interpolate: false,
              });
            }
            if (cached.view) {
              sections.push({
                name: VIEW_SECTION,
                text: views.render(cached.view, ctx.context),
                interpolate: false,
              });
            }
            return {
              ...payload,
              assembly: {
                ...payload.assembly,
                sections,
                system: renderSections(sections),
              },
            };
          } catch (error: unknown) {
            log.warn("Memory context assembly failed; the turn continues without it", {
              error: error instanceof Error ? error.message : String(error),
            });
            return payload;
          }
        };
        keep(
          ctx.bus.register<MemoryStepPrePayload>(
            "agent/pre-step",
            "waterfall",
            handler,
            ctx.context,
            {
              description:
                "Assembles the memory snapshot and View into the agent system prompt before each step.",
            }
          )
        );
      }

      if (settings.viewRoute) {
        keep(ctx.tools.register(new MemoryViewRouteTool(views), ctx.context));
      }
      if (settings.viewAction) {
        keep(
          ctx.tools.register(new MemoryViewActionTool(views), ctx.context)
        );
      }
      if (settings.skillsEnabled) {
        keep(
          ctx.skills.registerProvider(
            new MemorySkillProvider(memory),
            ctx.context
          )
        );
        const customRoot = settings.skillsCustomRoot.trim();
        if (customRoot !== "") {
          try {
            keep(
              ctx.skills.registerProvider(
                new MemoryCustomSkillRootProvider({ root: customRoot }),
                ctx.context
              )
            );
          } catch (error: unknown) {
            log.warn(
              `The memory custom skill root is unavailable; continuing without it: ${
                error instanceof Error ? error.message : String(error)
              }`
            );
          }
        }
      }
    };
    ctx.effect(remove);
    apply(first);
    ctx.effect(store.onChange(apply));

    // The routes are mounted once: they follow a restart, or the plugin turned off and on.
    if (first.skillsEnabled && ctx.registerController) {
      ctx.effect(ctx.registerController(MemorySkillController));
    }

    log.info("Registered memory harness bundle", { ...first, skillsCustomRoot: undefined });
  },
};

/**
 * @description Bundles exported by this plugin package
 * @const bundles
 * @type {MemoryHarnessBundle[]}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const bundles = [memoryBundle];

/**
 * @description Default export of the memory harness bundle
 * @summary Identical to {@link memoryBundle}; provided so the plugin manifest can
 * import the bundle without naming it.
 */
export default memoryBundle;
