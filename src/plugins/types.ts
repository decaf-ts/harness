import "reflect-metadata";
import { Context, type MaybeContextualArg } from "@decaf-ts/core";
import type { Model, ModelConstructor } from "@decaf-ts/decorator-validation";
import type {
  AnyPluginContribution,
  FlowStepContribution,
  LocaleNamespaceContribution,
  PageContribution,
  PanelContribution,
  PluginBundle,
  ThemeContribution,
} from "@decaf-ts/ui-decorators/plugin";
import type { AgentLoopService } from "../core/agent/AgentLoopService";
import type { EventBus } from "../core/events/EventBus";
import type { LlmProviderContribution } from "../shared/llm/decorators";
import type { ProviderSecretStoreLike } from "../core/credentials/types";
import type { LlmSelector } from "../core/llm/LlmSelector";
import type { SystemPromptService } from "../core/prompt/SystemPromptService";
import type { HarnessRegistry } from "../core/registry/HarnessRegistry";
import type { SessionLogService } from "../core/session/SessionLogService";
import type { SkillCatalogPublisher } from "../core/skills/SkillCatalogPublisher";
import type { SkillRegistryService } from "../core/skills/SkillRegistryService";
import type { ToolRegistry } from "../core/tools/ToolRegistry";
import type { PluginLoaderService } from "./PluginLoaderService";
import type { CommandRegistration } from "./commands/types";
import type { ContributionRegistry } from "./contributions/ContributionRegistry";

/**
 * @description Server capability a bundle may toggle from a plugin
 * @summary Keeps `src/plugins` independent from `src/server`: the server passes
 * an implementation in, and bundles only call the generic surface.
 * @interface HarnessServerSurface
 * @category Plugins
 */
export interface HarnessServerSurface {
  enableSse?(): () => void;
  /**
   * Adds a Nest controller class to the server module. The module is created
   * after plugin activation, so every controller registered here participates
   * in the generated HTTP surface. A controller mounted this way is gated by
   * the live plugin state: disabling the plugin makes its routes answer `404`
   * on the next request without a restart. Pass `{ always: true }` for a
   * controller that must stay reachable while the plugin is disabled (the
   * plugin settings routes).
   */
  registerController?(
    controller: any,
    options?: { always?: boolean }
  ): () => void;
  /**
   * Adds a plain HTTP route that is mounted before the framework router and
   * can be added or removed while the server is running. The returned disposer
   * removes the route immediately, so disabling the owning plugin makes the
   * path answer `404` without a restart. This is the runtime-feature surface:
   * it does not depend on the Nest module graph being built at boot.
   */
  registerRoute?(route: {
    method?: string | readonly string[];
    path: string;
    handler: (
      request: any,
      response: any,
      next: (error?: unknown) => void
    ) => void | Promise<void>;
  }): () => void;
}

/**
 * @description Runtime handed to every bundle registration
 * @summary Bundles receive the decaf services they are allowed to extend plus
 * an effect collector. Every registration a bundle performs must push its
 * disposer through {@link effect} so enabling and disabling the bundle is
 * reversible.
 * @interface BundleContext
 * @category Plugins
 */
export interface BundleContext extends HarnessServerSurface {
  readonly context: Context<any>;
  readonly bus: EventBus;
  readonly registry: HarnessRegistry;
  readonly sessions: SessionLogService;
  readonly tools: ToolRegistry;
  readonly prompts: SystemPromptService;
  readonly skills: SkillRegistryService;
  readonly skillCatalog?: SkillCatalogPublisher;
  readonly agents: AgentLoopService;
  readonly llm: LlmSelector;
  /** Encrypted provider credential store, when the server wired one. */
  readonly secrets?: ProviderSecretStoreLike;
  readonly plugin: InstalledPlugin;
  /** Live plugin loader, when the harness booted with plugin management. */
  readonly plugins?: PluginLoaderService;
  /** Server-plane contribution catalog, when the loader mounted one. */
  readonly contributions?: ContributionRegistry;
  /** Package id of the plugin being registered, when known. */
  readonly pluginId?: string;
  /** Negotiated plugin API version, when the loader negotiated one. */
  readonly apiVersion?: number;
  /**
   * Registers an additional persisted model with the active adapter flavour so
   * the server can expose its generated REST routes.
   */
  registerModel<M extends Model<boolean>>(model: ModelConstructor<M>): () => void;
  /**
   * Registers any contribution, including open generic kinds, and collects its
   * disposer as an effect. The loader stamps the owning `pluginId`.
   */
  registerContribution?(contribution: AnyPluginContribution): () => void;
  /** Registers a panel contribution and collects its disposer as an effect. */
  registerPanel?(contribution: PanelContribution): () => void;
  /** Registers a page contribution and collects its disposer as an effect. */
  registerPage?(contribution: PageContribution): () => void;
  /** Registers a flow-step contribution and collects its disposer as an effect. */
  registerFlowStep?(contribution: FlowStepContribution): () => void;
  /** Registers a theme contribution and collects its disposer as an effect. */
  registerTheme?(contribution: ThemeContribution): () => void;
  /** Registers a locale namespace contribution and collects its disposer as an effect. */
  registerLocaleNamespace?(
    contribution: LocaleNamespaceContribution
  ): () => void;
  /**
   * @description Registers an LLM provider contribution with the selector and the catalog.
   */
  registerLlmProvider?(
    contribution: LlmProviderContribution
  ): () => void;
  /**
   * @description Registers the executable half of a `command` contribution.
   * @summary The command metadata (id/label/description/pluginId) is declared
   * by a `command` contribution and read from the shared catalogue; this only
   * supplies the handler. The loader stamps the owning plugin and collects the
   * disposer, so a disabled plugin's command is no longer runnable.
   * @param {CommandRegistration} registration The command id and run function.
   * @returns {function(): void} Callback that unregisters the handler.
   */
  registerCommand?(registration: CommandRegistration): () => void;
  /**
   * Collects a reversible effect for the current bundle registration.
   */
  effect(disposer: () => void): void;
}

/**
 * @description A first-party or plugin-provided harness bundle
 * @summary Bundles are the unit of plugin extension: tools, prompt sections,
 * event listeners, models, and server surfaces. `register` must push every
 * disposer it creates through `ctx.effect`.
 * @interface HarnessBundle
 * @category Plugins
 */
export interface HarnessBundle {
  readonly name: string;
  /**
   * @description Registers the part of the bundle that stays active while the
   * plugin is disabled
   * @summary The loader runs this hook for every discovered plugin and keeps
   * its effects mounted across disable/enable toggles, so always-reachable
   * surfaces (a plugin's settings controller, model, and service imports) stay
   * available. The regular `register` still owns everything that only runs
   * while the plugin is enabled.
   */
  registerAlways?(ctx: BundleContext): void | Promise<void>;
  register(ctx: BundleContext): void | Promise<void>;
}

/**
 * @description An ordered set of bundles that composes a harness application
 * @interface HarnessProfile
 * @category Plugins
 */
export interface HarnessProfile {
  readonly name: string;
  readonly bundles: ReadonlyArray<string>;
}

/**
 * @description `package.json#decaf.plugin` manifest
 * @summary Declares the bundle entrypoints a plugin package ships. Entrypoints
 * are package-relative specifiers or absolute paths; the loader resolves them
 * from the plugin directory with `ObjectLoader`.
 * @interface HarnessPluginManifest
 * @category Plugins
 */
export interface HarnessPluginManifest {
  readonly bundles: ReadonlyArray<string>;
  /** Plugin API version negotiated for a v2 plugin manifest. */
  readonly apiVersion?: number;
  /** Stable plugin id from a v2 plugin manifest. */
  readonly id?: string;
  /** Capabilities declared by a v2 plugin manifest. */
  readonly capabilities?: ReadonlyArray<string>;
  /** Dependency ranges keyed by plugin id from a v2 plugin manifest. */
  readonly dependsOn?: Readonly<Record<string, string>>;
  /** Entry module scanned for decorator contributions when no bundles are declared. */
  readonly entry?: string;
}

/**
 * @description Plugin manifest block as read from `package.json`
 * @interface HarnessPluginPackageManifest
 * @category Plugins
 */
export interface HarnessPluginPackageManifest {
  readonly decaf?: {
    readonly plugin?: HarnessPluginManifest;
  };
}

/**
 * @description How a plugin package was loaded
 * @summary `source` means the plugin's own compiled package folder was loaded
 * in place (for example a built `plugins/<name>` folder in a checkout).
 * `npm` means it was loaded from an npm-installed module tree: a
 * `node_modules` directory or the configured install root. A harness
 * "workspace" (a folder an agent can browse) is unrelated to npm workspaces;
 * this mode only describes plugin package resolution.
 * @typedef PluginLoadingMode
 * @category Plugins
 */
export type PluginLoadingMode = "source" | "npm";

/**
 * @description An installed plugin discovered on disk
 * @interface InstalledPlugin
 * @category Plugins
 */
export interface InstalledPlugin {
  readonly name: string;
  readonly version: string;
  readonly directory: string;
  readonly manifest: HarnessPluginManifest;
  /** Whether the package was loaded in place from source or from an npm module tree. */
  readonly loadingMode?: PluginLoadingMode;
}

/**
 * @description Trust posture for an enabled plugin
 * @summary Enabling a plugin grants it full process-level trust: bundle
 * registration runs in the harness process with the complete service graph,
 * environment, persistence root, and network access. The sandbox boundary is
 * the OS process, not `BundleContext`.
 * @const PLUGIN_TRUST_MODEL
 * @category Plugins
 */
export const PLUGIN_TRUST_MODEL = "process" as const;

/**
 * @description The plugin trust model identifier
 * @typedef PluginTrustModel
 * @category Plugins
 */
export type PluginTrustModel = typeof PLUGIN_TRUST_MODEL;

/**
 * @description Public status of one installed plugin
 * @interface PluginStatus
 * @category Plugins
 */
export interface PluginStatus {
  readonly name: string;
  /** Stable manifest id (`decaf.plugin.id`), falling back to the package name. */
  readonly id: string;
  readonly version: string;
  readonly directory: string;
  readonly bundles: ReadonlyArray<string>;
  readonly enabled: boolean;
  readonly trustModel: PluginTrustModel;
  /** How the plugin package was loaded: in-place source or npm module. */
  readonly loadingMode?: PluginLoadingMode;
  readonly error?: string;
}

/**
 * @description A bundle prepared for registration
 * @interface ResolvedBundle
 * @category Plugins
 */
export interface ResolvedBundle {
  readonly plugin: InstalledPlugin;
  readonly bundle: HarnessBundle | PluginBundle;
}

/**
 * @description The bundle context contract re-exported for plugin authors
 * @const BUNDLE_CONTEXT_SERVICE_KEYS
 * @category Plugins
 */
export const BUNDLE_CONTEXT_SERVICE_KEYS = {
  bus: "harness-event-bus",
  registry: "harness-registry",
  sessions: "harness-sessions",
  tools: "harness-tools",
  prompts: "harness-prompts",
  skills: "harness-skills",
  skillCatalog: "harness-skill-catalog",
  agents: "harness-agents",
  llm: "harness-llm",
  plugins: "harness-plugins",
} as const;

/**
 * @description Whether a value looks like a {@link HarnessBundle}
 * @param {unknown} value - the value to inspect.
 * @return {boolean} true when the value exposes a name and a register function.
 * @function isHarnessBundle
 * @category Plugins
 */
export function isHarnessBundle(value: unknown): value is HarnessBundle {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === "string" &&
    candidate.name.length > 0 &&
    typeof candidate.register === "function"
  );
}

/**
 * @description Whether a value looks like a {@link HarnessProfile}
 * @param {unknown} value - the value to inspect.
 * @return {boolean} true when the value exposes a name and a bundle list.
 * @function isHarnessProfile
 * @category Plugins
 */
export function isHarnessProfile(value: unknown): value is HarnessProfile {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === "string" &&
    Array.isArray(candidate.bundles) &&
    candidate.bundles.every((entry) => typeof entry === "string")
  );
}

/**
 * @description Contextual argument accepted by plugin loader methods
 * @typedef PluginContextArgs
 * @category Plugins
 */
export type PluginContextArgs = MaybeContextualArg<any>;
