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
import type { LlmProviderContribution } from "../../shared/llm/decorators";
import type { ExternalInstaller } from "../core/externals/types";
import type { GpuDrivers } from "../core/gpu/types";
import type { PluginCommandEnvironment } from "../core/tools/childEnvironment";
import type { ProviderSecretStoreLike } from "../core/credentials/types";
import type { LlmSelector } from "../core/llm/LlmSelector";
import type { LlmCore } from "../core/llm/public";
import type { SystemPromptService } from "../core/prompt/SystemPromptService";
import type { HarnessRegistry } from "../core/registry/HarnessRegistry";
import type { SessionLogService } from "../core/session/SessionLogService";
import type { SkillCatalogPublisher } from "../core/skills/SkillCatalogPublisher";
import type { SkillRegistryService } from "../core/skills/SkillRegistryService";
import type { ToolRegistry } from "../core/tools/ToolRegistry";
import type { PluginLoaderService } from "./PluginLoaderService";
import type { PluginWatcherService } from "./PluginWatcherService";
import type { CommandRegistration } from "./commands/types";
import type { CommandRegistry } from "./commands/CommandRegistry";
import type { ContributionRegistry } from "./contributions/ContributionRegistry";
import type { PluginHttpRegistry } from "./PluginHttpRegistry";
import type { SessionEventTypeRegistry } from "../../shared/session/models";

/**
 * @description Server capability a bundle may toggle from a plugin
 * @summary Keeps `src/backend/plugins` independent from `src/backend/server`: the server passes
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
 * @description Presentation metadata attached to a registered plugin surface
 * @interface PluginSurfaceMetadata
 * @category Plugins
 */
export interface PluginSurfaceMetadata {
  readonly description?: string;
  readonly label?: string;
  readonly location?: string;
  readonly order?: number;
  readonly version?: string;
}

/**
 * @description Scoped service operations exposed on a bundle context
 * @summary Provides, resolves, requires, and replaces services through the
 * plugin's scope while keeping seam replacement restricted to allowed seams.
 * @interface BundleServices
 * @category Plugins
 */
export interface BundleServices {
  provide<T>(
    key: string,
    value: T,
    metadata?: PluginSurfaceMetadata
  ): () => void;
  resolve<T = unknown>(key: string): T;
  require<T = unknown>(key: string): T;
  replace<T extends object>(seamKey: string, impl: T): () => void;
}

/**
 * @description Handler invoked when a plugin's runtime configuration changes
 * @param {Readonly<Record<string, unknown>>} config - full effective configuration.
 * @param {ReadonlyArray<string>} changedKeys - top-level keys that changed.
 * @return {void | Promise<void>}
 * @typedef PluginConfigChangeHandler
 * @category Plugins
 */
export type PluginConfigChangeHandler = (
  config: Readonly<Record<string, unknown>>,
  changedKeys: ReadonlyArray<string>
) => void | Promise<void>;

/**
 * @description Host control surface exposed to plugins declaring the `control` capability
 * @summary Allowlisted view of the control service hub mounted by the control plugin.
 * Plugins use it to register, inspect and unregister rpc-style control surfaces
 * without importing the control backend package directly.
 * @interface BundleControlSurface
 * @category Plugins
 */
export interface BundleControlSurface {
  registerSurface(descriptor: unknown, handlers?: unknown): () => void;
  unregisterSurface?(surfaceId: string): boolean;
  hasSurface?(surfaceId: string): boolean;
  listSurfaces?(): unknown[];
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
  readonly config?: Readonly<Record<string, unknown>>;
  readonly onConfigChange?: (
    handler: PluginConfigChangeHandler,
    options?: EffectOptions
  ) => () => void;
  readonly bus: EventBus;
  readonly registry: HarnessRegistry;
  readonly sessions: SessionLogService;
  readonly tools: ToolRegistry;
  readonly prompts: SystemPromptService;
  readonly skills: SkillRegistryService;
  readonly skillCatalog?: SkillCatalogPublisher;
  readonly agents: AgentLoopService;
  readonly llm: LlmSelector;
  /**
   * The host's own LLM core module (`@decaf-ts/harness/llm`), for a plugin that
   * builds LLM adapters: a built plugin cannot import it by value, and a second
   * copy would have its own credential resolver.
   */
  readonly llmCore?: LlmCore;
  /**
   * The host's shared session event type registry (`sessionEventTypes` from
   * `@decaf-ts/harness/shared`): a built plugin cannot import it by value, and
   * a second copy would have its own registry.
   */
  readonly sessionEventTypes?: SessionEventTypeRegistry;
  /** Encrypted provider credential store, when the server wired one. */
  readonly secrets?: ProviderSecretStoreLike;
  /** Installs what a plugin needs from a fixed plan, inside `externals`. */
  readonly installer?: ExternalInstaller;
  /** The graphics card drivers, for a plugin or model that needs the GPU. */
  readonly gpu?: GpuDrivers;
  /**
   * The one builder of the environment of a command (capability `services`): a
   * built plugin cannot import it by value. It gives no access to the LLM core.
   */
  readonly commandEnvironment?: PluginCommandEnvironment;
  /** The TCP port this server bound to, after listen; undefined before listening. */
  readonly serverPort?: () => number | undefined;
  /**
   * Absolute folder of the harness home resolved at start by `core/home`: the
   * environment variable, the stored choice after its verified copy, or the
   * default. A plugin that keeps files under the home uses this value instead
   * of reading `HARNESS__HOME` alone, so a chosen folder is followed.
   */
  readonly harnessHome?: string;
  /** Allowlisted control surface hub, available to plugins declaring capability `control`. */
  readonly control?: BundleControlSurface;
  readonly plugin: InstalledPlugin;
  /** Live plugin loader, when the harness booted with plugin management. */
  readonly plugins?: PluginLoaderService;
  /** Opt-in plugin file watcher, when the server wired one. */
  readonly pluginWatcher?: PluginWatcherService;
  /** Server-plane contribution catalog, when the loader mounted one. */
  readonly contributions?: ContributionRegistry;
  /** Live plugin route/controller registry, when the server wired one. */
  readonly pluginHttp?: PluginHttpRegistry;
  /** Executable command handler registry, when the loader mounted one. */
  readonly commands?: CommandRegistry;
  /** Package id of the plugin being registered, when known. */
  readonly pluginId?: string;
  /** Negotiated plugin API version, when the loader negotiated one. */
  readonly apiVersion?: number;
  /** Scoped service resolution/registration/replacement wrappers. */
  readonly services?: BundleServices;
  /**
   * Creates a child context whose service resolution is overridden by `overrides`.
   * @param {Partial<BundleContext>} overrides - service overrides applied in the child context; arbitrary service keys may also be overridden.
   * @return {BundleContext} the child context.
   */
  extend?(
    overrides: Partial<BundleContext> & Record<string, unknown>
  ): BundleContext;
  /**
   * Creates a child context that hides the named parent service keys.
   * @param {string[]} keys - parent service keys to hide.
   * @return {BundleContext} the child context.
   */
  isolate?(keys: readonly string[]): BundleContext;
  /**
   * Resolves a service through the current context scope.
   * @template T The resolved service type; defaults to `unknown`.
   * @param {string} key - service key to resolve.
   * @return {T} the resolved service instance.
   */
  resolve?<T = unknown>(key: string): T;
  /**
   * Resolves a required service through the current context scope.
   * @template T The resolved service type; defaults to `unknown`.
   * @param {string} key - service key to resolve.
   * @return {T} the resolved service instance.
   */
  require?<T = unknown>(key: string): T;
  /**
   * @description Registers an additional persisted model with the active adapter flavour so
   * the server can expose its generated REST routes.
   * @template M - the persisted model type.
   * @param {ModelConstructor<M>} model - the persisted model class to register.
   * @param {Object} [options] - registration options.
   * @param {boolean} [options.always] - keep the model registered while the plugin is disabled.
   * @returns {Function} a disposer that unregisters the model.
   */
  registerModel<M extends Model<boolean>>(
    model: ModelConstructor<M>,
    options?: { always?: boolean }
  ): () => void;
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
   * @description Collects a reversible effect for the current bundle registration.
   * @summary Pushes the sync or async disposer onto the plugin's effect stack.
   * Effects unwind in reverse registration order when the plugin is disabled,
   * removed, updated, pruned, or fails activation, and the loader awaits each
   * disposer (bounded by `PluginLoaderConfig.effectDisposeTimeoutMs`, default
   * 8000ms) before continuing with the next one. A throwing, rejecting, or
   * timed-out disposer is logged once and recorded in
   * {@link PluginStatus.unwindErrors} without blocking the remaining effects.
   * Optional `label` and `group` metadata feed {@link PluginStatus.effects} and
   * unwind error reporting after secret redaction, control/ANSI stripping, and
   * truncation to 128 characters. Every registration a bundle performs should
   * route its cleanup through this method.
   * @param {EffectDisposer} disposer - Sync or async cleanup callback.
   * @param {EffectOptions} [options] - Optional label/group diagnostics metadata.
   */
  effect(disposer: EffectDisposer, options?: EffectOptions): void;
}

/**
 * @description A disposer for one reversible bundle effect
 * @summary Sync or async cleanup callback collected through
 * {@link BundleContext.effect}. Disposers run in reverse registration order
 * when their plugin is disabled, removed, updated, pruned, or fails
 * activation, and the loader awaits any returned promise (bounded by
 * `PluginLoaderConfig.effectDisposeTimeoutMs`, default 8000ms) before running
 * the next disposer. A timeout is treated as a disposer failure. A synchronous
 * `() => void` disposer remains assignable.
 * @typedef {function(): (void|Promise<void>)} EffectDisposer
 * @category Plugins
 * @memberOf module:harness
 */
export type EffectDisposer = () => void | Promise<void>;

/**
 * @description Optional diagnostics metadata for a reversible bundle effect
 * @summary `label` and `group` only affect status reporting and unwind error
 * diagnostics; they do not change disposal order or behavior. Both are passed
 * through secret redaction, control/ANSI stripping, and truncated to 128
 * characters before storage or reporting. Effects that share the same `group`
 * and `label` are aggregated with a count in {@link PluginStatus.effects}.
 * @interface EffectOptions
 * @category Plugins
 * @memberOf module:harness
 */
export interface EffectOptions {
  /** Human-readable name used in logs and {@link PluginUnwindFailure.label}. */
  label?: string;
  /** Grouping key used to bucket the effect in {@link PluginStatus.effects}. */
  group?: string;
}

/**
 * @description A collected effect together with its diagnostics metadata
 * @summary Stored on the plugin's effect stack in registration order and popped
 * from the end during unwind. `dispose` is awaited on unwind with the configured
 * per-disposer timeout; `label` and `group` mirror the {@link EffectOptions}
 * supplied through {@link BundleContext.effect} after diagnostic sanitization.
 * @interface EffectRecord
 * @category Plugins
 * @memberOf module:harness
 */
export interface EffectRecord {
  /** Sanitized, redacted effect label truncated to 128 characters when supplied. */
  label?: string;
  /** Sanitized, redacted grouping key truncated to 128 characters when supplied. */
  group?: string;
  /** Sync or async disposer awaited when the effect is unwound. */
  dispose: EffectDisposer;
}

/**
 * @description One disposer failure recorded while unwinding a plugin
 * @summary Report of a throwing synchronous disposer, a rejecting async
 * disposer, or a disposer that exceeded the effect dispose timeout. Unwinding
 * continues past the failure, and accumulated failures are exposed through
 * {@link PluginStatus.unwindErrors} in unwind order. `label` and `message` are
 * secret-redacted, control/ANSI stripped, and truncated to 128 and 500
 * characters respectively.
 * @interface PluginUnwindFailure
 * @category Plugins
 * @memberOf module:harness
 */
export interface PluginUnwindFailure {
  /** Sanitized label of the failing effect, truncated to 128 characters, when registered with one. */
  label?: string;
  /** Secret-redacted, control/ANSI-stripped error message truncated to 500 characters. */
  message: string;
}

/**
 * @description Grouped count of a plugin's active effects
 * @summary The loader groups active {@link EffectRecord} entries by their
 * optional `group` and `label` pair after diagnostic sanitization and reports
 * one summary per distinct pair, preserving first-seen order. `count` is the
 * number of active effects in that bucket.
 * @interface PluginEffectSummary
 * @category Plugins
 * @memberOf module:harness
 */
export interface PluginEffectSummary {
  /** Sanitized label shared by the effects in this bucket, truncated to 128 characters, when present. */
  label?: string;
  /** Sanitized group shared by the effects in this bucket, truncated to 128 characters, when present. */
  group?: string;
  /** Number of active effects in this bucket. */
  count: number;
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
   * @summary The loader never runs this hook for every discovered plugin. It
   * runs only for a plugin that is currently authorized and trusted (an
   * allowlisted or explicitly enabled plugin that is not disabled by the boot
   * or patch kill-switch), and only when any configured `PluginLoaderConfig.always`
   * trust list also includes it. Its effects stay mounted across disable/enable
   * toggles while the plugin remains trusted, so always-reachable surfaces (a
   * plugin's settings controller, model, and service imports) stay available.
   * The regular `register` still owns everything that only runs while the
   * plugin is enabled.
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
  /** Service keys that must be provided (reactively) before activation. */
  readonly inject?: ReadonlyArray<string> | Readonly<Record<string, boolean>>;
  /** Entry module scanned for decorator contributions when no bundles are declared. */
  readonly entry?: string;
  /** Optional harness compatibility declaration. */
  readonly compatibility?: {
    readonly harness?: string;
  };
  /**
   * Whether configuration, sources, trust and activation are local-user-only.
   * Model tools must refuse to change or enable such a plugin.
   */
  readonly localUserOnly?: boolean;
  /**
   * The package is an example to read and copy: scanning a folder skips it, so it is never installed
   * by itself. Only a directory given by name (`pluginDirs`) loads it.
   */
  readonly reference?: boolean;
  /**
   * Settings section of the plugin, a copy of the `@panel` of its settings model. Read from
   * `package.json`, so the section is published while the plugin is off, when its code is never loaded.
   */
  readonly settings?: PluginSettingsDeclaration;
  /**
   * How the plugin is shown in the onboarding window's plugin step. Read from `package.json`, so the
   * text exists while the plugin is off; an invalid block is ignored with one warning.
   */
  readonly onboarding?: PluginOnboardingDeclaration;
  /**
   * Optional control-surface declaration (`decaf.plugin.control`): classifies
   * or closes the contribution-derived dcp-1 surface (surface id/title/tags,
   * default risk/tier/approval/phrases/backing, per-op overrides, allowlists and
   * form schemas). Read from `package.json`, so it exists before plugin code runs.
   */
  readonly control?: Readonly<Record<string, unknown>>;
  /** Optional plugin config schema/defaults metadata. */
  readonly config?: {
    readonly schema?: Readonly<Record<string, unknown>>;
    readonly defaults?: Readonly<Record<string, unknown>>;
    readonly volatile?: ReadonlyArray<string>;
    /** Config keys whose identifier values stay visible in redacted snapshots. */
    readonly redactExempt?: ReadonlyArray<string>;
  };
}

/**
 * @description Settings section a plugin declares in its manifest (`decaf.plugin.settings`)
 * @interface PluginSettingsDeclaration
 * @category Plugins
 */
export interface PluginSettingsDeclaration {
  /** Id of the `@panel` of the settings model. */
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly order?: number;
}

/**
 * @description One language of a text of the onboarding block (`en` required, `pt` optional)
 * @interface PluginOnboardingText
 * @category Plugins
 */
export interface PluginOnboardingText {
  readonly en: string;
  readonly pt?: string;
}

/**
 * @description How a plugin is shown in the onboarding window's plugin step (`decaf.plugin.onboarding`)
 * @summary No `optional` means information only; no `selected` means not ticked at first; an absent block
 * means the plugin is not listed. `title.en` is required, at most 40 characters; a description at most 80.
 * @interface PluginOnboardingDeclaration
 * @category Plugins
 */
export interface PluginOnboardingDeclaration {
  /** Position in its list; lower comes first. */
  readonly order?: number;
  /** The plugin has a switch in the onboarding; without it the plugin is information only. */
  readonly optional?: true;
  /** The plugin starts ticked in the onboarding. */
  readonly selected?: true;
  /** Name of the plugin in the onboarding. */
  readonly title: PluginOnboardingText;
  /** One line of what the plugin does. */
  readonly description?: PluginOnboardingText;
}

/**
 * @description Settings section published in the `settings` list of `GET /plugins/ui-contributions`
 * @interface PluginSettingsSection
 * @category Plugins
 */
export interface PluginSettingsSection extends PluginSettingsDeclaration {
  /** Manifest id of the plugin. */
  readonly pluginId: string;
  /** Whether the plugin is on: its `@panel` is registered. */
  readonly enabled: boolean;
}

/**
 * @description Result of checking a plugin manifest against the harness version
 * @interface ManifestCompatibility
 * @category Plugins
 */
export interface ManifestCompatibility {
  readonly ok: boolean;
  readonly harnessVersion: string;
  readonly required?: string;
  readonly reason?: string;
}

/**
 * @description Lifecycle state of a loaded plugin entry
 * @summary `ending` means the plugin is off or stopped while a detached
 * disposer from its last unwind is still running; it returns to `inactive` or
 * `pending` once that work settles.
 * @typedef PluginRuntimeState
 * @category Plugins
 */
export type PluginRuntimeState =
  | "inactive"
  | "pending"
  | "active"
  | "failed"
  | "ending";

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
  compatibility?: ManifestCompatibility;
  validationError?: string;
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
 * @description Options controlling a runtime plugin configuration update
 * @interface PluginConfigUpdateOptions
 * @category Plugins
 */
export interface PluginConfigUpdateOptions {
  merge?: boolean;
  replace?: boolean;
  persist?: boolean;
}

/**
 * @description Current configuration state of a plugin
 * @interface PluginConfigStatus
 * @category Plugins
 */
export interface PluginConfigStatus {
  readonly schema?: Readonly<Record<string, unknown>>;
  readonly defaults?: Readonly<Record<string, unknown>>;
  readonly current?: Readonly<Record<string, unknown>>;
  readonly volatile?: ReadonlyArray<string>;
}

/**
 * @description Public status of one installed plugin
 * @interface PluginStatus
 * @category Plugins
 */
export interface PluginStatus {
  /** Installed package name. */
  readonly name: string;
  /** Stable manifest id (`decaf.plugin.id`), falling back to the package name. */
  readonly id: string;
  /** Installed package version. */
  readonly version: string;
  /** Absolute directory of the installed plugin package. */
  readonly directory: string;
  /**
   * Resolved bundle names of an enabled plugin, falling back to the manifest
   * bundle specifiers. Empty while the plugin is not enabled.
   */
  readonly bundles: ReadonlyArray<string>;
  /**
   * Whether the plugin is currently activated. The committed flag flips to
   * `true` only after activation completes and flips to `false` after disable
   * unwinding finishes; use {@link PluginLoaderService.isEnabled} for live route
   * gating, which also treats in-flight transitions as not routable.
   */
  readonly enabled: boolean;
  /** Set when the plugin is part of the application and can never be turned off or removed. */
  readonly locked?: boolean;
  /** Trust posture for the plugin; always `"process"`. */
  readonly trustModel: PluginTrustModel;
  /** Whether an interactive tool approval channel is currently available. */
  readonly approvalChannel?: "interactive" | "unavailable";
  /** How the plugin package was loaded: in-place source or npm module. */
  readonly loadingMode?: PluginLoadingMode;
  compatibility?: ManifestCompatibility;
  harnessVersion?: string;
  required?: string;
  uninstalled?: boolean;
  managed?: boolean;
  /** Failure message from the last activation failure, when present. */
  readonly error?: string;
  /** Runtime lifecycle state for this plugin entry. */
  readonly state?: PluginRuntimeState;
  /** Declared manifest capabilities. */
  readonly capabilities?: ReadonlyArray<string>;
  /** Declared manifest plugin dependency ranges. */
  readonly dependsOn?: Readonly<Record<string, string>>;
  /** Declared manifest service injection requirements. */
  readonly inject?: ReadonlyArray<string> | Readonly<Record<string, boolean>>;
  /** Declared, redacted plugin config schema, defaults, current values, and volatile keys. */
  readonly config?: PluginConfigStatus;
  /** How the plugin is shown in the onboarding window's plugin step, from its manifest. */
  readonly onboarding?: PluginOnboardingDeclaration;
  /** Declared control-surface metadata from `decaf.plugin.control`, when present. */
  readonly control?: Readonly<Record<string, unknown>>;
  /** Unmet `dependsOn` plugin ids/ranges when the plugin is pending or failed. */
  readonly missingDependencies?: ReadonlyArray<string>;
  /** Unmet `inject` service keys when the plugin is pending. */
  readonly missingServices?: ReadonlyArray<string>;
  /**
   * Whether a live change could not be applied and needs a restart to take
   * effect. Set by the opt-in watcher reload path while the previous runtime
   * keeps serving traffic.
   */
  readonly requiresRestart?: boolean;
  /** Human-readable reason why the plugin requires a restart. */
  readonly restartReason?: string;
  /**
   * Failures recorded while unwinding the plugin's effects, in unwind order.
   * Present only when at least one disposer threw, rejected, or timed out;
   * labels and messages are secret-redacted, control/ANSI stripped, and
   * truncated to 128 and 500 characters respectively.
   */
  readonly unwindErrors?: ReadonlyArray<PluginUnwindFailure>;
  /**
   * Grouped summary of the plugin's active effects, with labels, groups, and
   * counts. Labels and groups are secret-redacted, control/ANSI stripped, and
   * truncated to 128 characters. Present only while the plugin has registered
   * effects; cleared after a clean unwind.
   */
  readonly effects?: ReadonlyArray<PluginEffectSummary>;
}

/**
 * @description One watcher failure or reload failure recorded by the plugin watcher
 * @interface PluginWatcherError
 * @category Plugins
 */
export interface PluginWatcherError {
  /** Plugin package name involved, when resolvable. */
  readonly plugin?: string;
  /** Watched root that produced the event, when known. */
  readonly root?: string;
  /** File path that triggered the reload, when available. */
  readonly path?: string;
  /** Secret-redacted, control/ANSI-stripped failure message. */
  readonly message: string;
  /** ISO timestamp when the failure was recorded. */
  readonly at: string;
}

/**
 * @description Public status of the opt-in plugin file watcher
 * @interface PluginWatcherStatus
 * @category Plugins
 */
export interface PluginWatcherStatus {
  /** Whether watching is currently enabled and active. */
  readonly enabled: boolean;
  /** Alias of {@link PluginWatcherStatus.enabled}. */
  readonly active: boolean;
  /** Resolved roots currently watched. */
  readonly roots: ReadonlyArray<string>;
  /** Per-plugin coalescing debounce window in milliseconds. */
  readonly debounceMs: number;
  /** Plugin names with a coalesced reload pending. */
  readonly pending: ReadonlyArray<string>;
  /** Completed reload attempts since the watcher started. */
  readonly reloads: number;
  /** Bounded recent watcher/reload errors, oldest first. */
  readonly errors: ReadonlyArray<PluginWatcherError>;
  /** Most recent reload outcome, when at least one reload ran. */
  readonly lastReload?: {
    readonly plugin: string;
    readonly at: string;
    readonly ok: boolean;
    readonly message?: string;
  };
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
