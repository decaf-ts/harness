import type { Context } from "@decaf-ts/core";

/**
 * @description Supported event-bus dispatch strategies
 * @summary Mirrors the harness `EventBus` modes: `emit` is fire-and-forget,
 * `parallel` awaits every handler concurrently, `serial` awaits handlers in
 * registration order, `waterfall` feeds each handler's result into the next,
 * and `bail` stops at the first handler that returns a value.
 * @typedef {"emit" | "parallel" | "serial" | "waterfall" | "bail"} GenuiDispatchMode
 * @memberOf module:harness-genui
 */
export type GenuiDispatchMode =
  | "emit"
  | "parallel"
  | "serial"
  | "waterfall"
  | "bail";

/**
 * @description Minimal event-bus contract consumed by the GenUI bundle
 * @summary The bundle registers turn-boundary and action handlers through
 * `register`, and appends durable events through `dispatch`. Every registration
 * returns a disposer pushed through `ctx.effect`.
 * @interface GenuiEventBus
 * @memberOf module:harness-genui
 */
export interface GenuiEventBus {
  register<C>(
    event: string,
    mode: GenuiDispatchMode,
    handler: (payload: C, next: (value?: C) => C | Promise<C>) => unknown,
    ...args: any[]
  ): () => void;
  dispatch<C>(event: string, payload: C, ...args: any[]): Promise<C>;
}

/**
 * @description Minimal prompt-section contract consumed by the GenUI bundle
 * @summary The GenUI fence and reference sections are ordered prompt sections
 * with static text; no interpolation is used because the fence text contains
 * literal braces.
 * @interface GenuiPromptSection
 * @memberOf module:harness-genui
 */
export interface GenuiPromptSection {
  /** Unique section name. */
  name: string;
  /** Description of what this section contributes to the prompt. */
  description?: string;
  /** Finite sort key; lower renders earlier. */
  order: number;
  /** Static text or a synchronous provider. */
  text: string | ((context: unknown) => string);
  /** When `false`, `{{variable}}` placeholders stay untouched. */
  interpolate?: boolean;
}

/**
 * @description Minimal prompt-service contract consumed by the GenUI bundle
 * @interface GenuiPromptService
 * @memberOf module:harness-genui
 */
export interface GenuiPromptService {
  section(definition: GenuiPromptSection, ...args: any[]): () => void;
}

/**
 * @description Minimal skill-candidate contract consumed by the GenUI bundle
 * @interface GenuiSkillCandidate
 * @memberOf module:harness-genui
 */
export interface GenuiSkillCandidate {
  /** Skill name; always `genui`. */
  name: string;
  /** Routing description read from the vendored SKILL.md frontmatter. */
  description: string;
  /** Catalog layer that grants the skill its default rank. */
  source?: string;
  /** Bundled skills win ties through the lowest rank. */
  rank?: number;
  /** Built-in layer this provider serves. */
  layer?: string;
  /** Model-invocable flag published to the catalog. */
  invocation?: Record<string, unknown>;
  /** Absolute path to the skill directory. */
  path?: string;
  /** ABSOLUTE path to the SKILL.md body. */
  locator?: string;
}

/**
 * @description Minimal skill-content contract consumed by the GenUI bundle
 * @interface GenuiSkillContent
 * @memberOf module:harness-genui
 */
export interface GenuiSkillContent extends GenuiSkillCandidate {
  /** Full SKILL.md body without the frontmatter. */
  content: string;
}

/**
 * @description Minimal skill-provider contract consumed by the GenUI bundle
 * @interface GenuiSkillProvider
 * @memberOf module:harness-genui
 */
export interface GenuiSkillProviderContract {
  /** Unique provider name. */
  readonly name: string;
  /** Discover the bundled `genui` skill. */
  discover(): Promise<GenuiSkillCandidate[]>;
  /** Load the bundled `genui` skill body. */
  load(name: string): Promise<GenuiSkillContent | undefined>;
}

/**
 * @description Minimal skill-registry contract consumed by the GenUI bundle
 * @interface GenuiSkillService
 * @memberOf module:harness-genui
 */
export interface GenuiSkillService {
  registerProvider(provider: GenuiSkillProviderContract, ...args: any[]): () => void;
  load(name: string, ...args: any[]): Promise<GenuiSkillContent | undefined>;
}

/**
 * @description Minimal tool-definition contract consumed by the GenUI bundle
 * @interface GenuiToolDefinition
 * @memberOf module:harness-genui
 */
export interface GenuiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, any>;
  requiresApproval?: boolean;
}

/**
 * @description Minimal tool-registry contract consumed by the GenUI bundle
 * @interface GenuiToolService
 * @memberOf module:harness-genui
 */
export interface GenuiToolService {
  register(tool: GenuiToolDefinition & Record<string, any>, ...args: any[]): () => void;
}

/**
 * @description Installed plugin metadata passed to the bundle
 * @interface GenuiInstalledPlugin
 * @memberOf module:harness-genui
 */
export interface GenuiInstalledPlugin {
  /** npm package name. */
  readonly name: string;
  /** Installed version. */
  readonly version: string;
  /** Absolute plugin package directory. */
  readonly directory: string;
}

/**
 * @description Bundle context surface the GenUI plugin consumes
 * @summary Structural mirror of the harness `BundleContext`; the plugin package
 * does not depend on the harness module graph, so it declares only the members
 * it uses and the loader accepts it structurally.
 * @interface GenuiBundleContext
 * @memberOf module:harness-genui
 */
export interface GenuiBundleContext {
  /** decaf context forwarded to every service call. */
  readonly context: Context<any>;
  /** Harness event bus. */
  readonly bus: GenuiEventBus;
  /** Tool registry. */
  readonly tools: GenuiToolService;
  /** System prompt service. */
  readonly prompts: GenuiPromptService;
  /** Skill registry. */
  readonly skills: GenuiSkillService;
  /** Installed plugin metadata. */
  readonly plugin: GenuiInstalledPlugin;
  /** Global folder of the harness resolved by the host (`HARNESS__HOME`, choice or default). */
  readonly harnessHome?: string;
  /** Collects a reversible effect for this registration. */
  effect(disposer: () => void): void;
  /** Adds a Nest controller to the generated HTTP surface. */
  registerModel(model: any, options?: { always?: boolean }): () => void;
  registerController?(controller: any, options?: { always?: boolean }): () => void;
}

/**
 * @description A harness bundle exported by this plugin
 * @interface GenuiHarnessBundle
 * @memberOf module:harness-genui
 */
export interface GenuiHarnessBundle {
  readonly name: string;
  /** Registers what stays while the plugin is off: the settings model and routes. */
  registerAlways?(ctx: GenuiBundleContext): void;
  register(ctx: GenuiBundleContext): void | Promise<void>;
}

/**
 * @description Minimal session API used by the action relay
 * @summary The GenUI action endpoint appends a durable `genui/action` event and
 * then enqueues the same text the composer would send, so rendered-component
 * clicks reach the model through one provenance-preserving seam.
 * @interface GenuiSessionApi
 * @memberOf module:harness-genui
 */
export interface GenuiSessionApi {
  sendMessage(sessionId: string, content: string, ...args: any[]): Promise<unknown>;
}

/**
 * @description Minimal session-log contract used by the fence-feedback loop
 * @summary Reads the durable history of a session to inspect the final
 * assistant reply of the turn that just stopped.
 * @interface GenuiSessionLog
 * @memberOf module:harness-genui
 */
export interface GenuiSessionLog {
  getSession(sessionId: string, ...args: any[]): Promise<Record<string, any>>;
  history(sessionId: string, ...args: any[]): Promise<Array<Record<string, any>>>;
  append(
    sessionId: string,
    type: string,
    payload: Record<string, any>,
    ...args: any[]
  ): Promise<Record<string, any>>;
}
