import type { Context } from "@decaf-ts/core";

/**
 * @description Event registration mode accepted by the harness bus
 * @summary Mirrors the harness `DispatchMode`; the workflow plugin only uses
 * `bail` (the tool guard channel) and `emit` (audit notifications).
 * @typedef WorkflowDispatchMode
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export type WorkflowDispatchMode =
  | "emit"
  | "parallel"
  | "serial"
  | "waterfall"
  | "bail";

/**
 * @description Minimal event-bus surface used by the workflow plugin
 * @summary Keeps the plugin decoupled from the harness runtime package: the
 * bundle receives the live bus through its context and services only register
 * reversible handlers and dispatch audit events.
 * @interface WorkflowEventBus
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowEventBus {
  register<C>(
    event: string,
    mode: WorkflowDispatchMode,
    handler: (payload: C, next: (value?: C) => C | Promise<C>) => unknown,
    ...args: any[]
  ): () => void;
  dispatch<C>(event: string, payload: C, ...args: any[]): Promise<C>;
}

/**
 * @description Skill layer served by a bundled provider
 * @typedef WorkflowSkillLayer
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export type WorkflowSkillLayer = "project" | "custom" | "user";

/**
 * @description Skill summary returned during discovery
 * @interface WorkflowSkillCandidate
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowSkillCandidate {
  name: string;
  description: string;
  source: WorkflowSkillLayer;
  path?: string;
  rank?: number;
}

/**
 * @description Full skill content returned by a provider load
 * @interface WorkflowSkillContent
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowSkillContent extends WorkflowSkillCandidate {
  content: string;
}

/**
 * @description Contract implemented by the bundled skill providers
 * @interface WorkflowSkillProvider
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowSkillProvider {
  readonly name: string;
  readonly layers?: readonly WorkflowSkillLayer[];
  discover(): Promise<WorkflowSkillCandidate[]>;
  load(name: string): Promise<WorkflowSkillContent | undefined>;
}

/**
 * @description Minimal skill-registry surface used by the workflow plugin
 * @interface WorkflowSkillRegistry
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowSkillRegistry {
  registerProvider(provider: WorkflowSkillProvider, ...args: any[]): () => void;
  load(name: string, ...args: any[]): Promise<WorkflowSkillContent>;
  catalog(...args: any[]): Promise<WorkflowSkillCandidate[]>;
}

/**
 * @description Minimal tool contract used by the workflow plugin
 * @interface WorkflowTool
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowTool {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, any>;
  readonly requiresApproval?: boolean;
  execute(args: Record<string, any>, execution?: any): Promise<any>;
  definition(...args: any[]): any;
}

/**
 * @description Minimal tool-registry surface used by the workflow plugin
 * @interface WorkflowToolRegistry
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowToolRegistry {
  register(tool: WorkflowTool, ...args: any[]): () => void;
  configure(config: Record<string, any>, ...args: any[]): void;
  settings(...args: any[]): Record<string, any>;
  get(name: string, ...args: any[]): WorkflowTool | undefined;
  list(...args: any[]): Array<{ name: string }>;
}

/**
 * @description Minimal durable session-log surface used by the workflow plugin
 * @interface WorkflowSessionLog
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowSessionLog {
  createSession(
    input?: {
      sessionId?: string;
      title?: string;
      model?: string;
      provider?: string;
      status?: string;
      parentSessionId?: string;
      origin?: string;
    },
    ...args: any[]
  ): Promise<any>;
  getSession(sessionId: string, ...args: any[]): Promise<any>;
  append(
    sessionId: string,
    type: string,
    payload?: Record<string, any>,
    ...args: any[]
  ): Promise<any>;
  history(sessionId: string, ...args: any[]): Promise<Array<Record<string, any>>>;
}

/**
 * @description Minimal agent-loop surface used by the workflow plugin
 * @summary Delegation starts one child turn through this seam; the loop owns
 * the LLM call, tool execution, and durable events.
 * @interface WorkflowAgentLoop
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowAgentLoop {
  runTurn(
    sessionId: string,
    input: string | { content: string; id?: string },
    options?: Record<string, any>,
    ...args: any[]
  ): Promise<{
    turnId: string;
    events: Array<Record<string, any>>;
    response?: Record<string, any>;
    finishReason: string;
    cancelled: boolean;
    steps: number;
  }>;
}

/**
 * @description Minimal LLM selector surface used by the workflow plugin
 * @interface WorkflowLlm
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowLlm {
  readonly provider: string;
  readonly modelName: string;
  readonly ready: boolean;
  ensureReady(...args: any[]): Promise<void>;
}

/**
 * @description Minimal system-prompt surface used by the workflow plugin
 * @interface WorkflowPromptService
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowPromptService {
  section(
    definition: {
      name: string;
      order: number;
      text: string | ((context: Record<string, any>) => string);
      interpolate?: boolean;
    },
    ...args: any[]
  ): () => void;
}

/**
 * @description An installed plugin as reported to a bundle
 * @interface WorkflowInstalledPlugin
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowInstalledPlugin {
  readonly name: string;
  readonly version: string;
  readonly directory: string;
}

/**
 * @description Runtime handed to the workflow bundle registration
 * @summary Mirrors the subset of the harness `BundleContext` the plugin uses.
 * Every registration must return a disposer and be pushed through
 * {@link effect} so disabling the plugin is reversible.
 * @interface WorkflowBundleContext
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowBundleContext {
  readonly context: Context<any>;
  readonly bus: WorkflowEventBus;
  readonly sessions: WorkflowSessionLog;
  readonly tools: WorkflowToolRegistry;
  readonly prompts: WorkflowPromptService;
  readonly skills: WorkflowSkillRegistry;
  readonly agents: WorkflowAgentLoop;
  readonly llm: WorkflowLlm;
  readonly plugin: WorkflowInstalledPlugin;
  /**
   * @description Register a decaf model with the harness persistence layer
   * @param {any} model - the model class to register.
   * @param {Object} [options] - registration options.
   * @param {boolean} [options.always] - keep the model registered while the plugin is disabled.
   * @returns {Function} a disposer that unregisters the model.
   */
  registerModel(model: any, options?: { always?: boolean }): () => void;
  effect(disposer: () => void): void;
  enableSse?(): () => void;
  registerController?(
    controller: any,
    options?: { always?: boolean }
  ): () => void;
}

/**
 * @description A workflow harness bundle
 * @interface WorkflowHarnessBundle
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowHarnessBundle {
  readonly name: string;
  /**
   * @description Register the always-available part of the bundle
   * @summary Runs for every discovered plugin, even while disabled, so the
   * settings controller, preferences model, and service stay available.
   * @param {WorkflowBundleContext} ctx - the harness bundle context.
   * @returns {void | Promise<void>}
   */
  registerAlways?(ctx: WorkflowBundleContext): void | Promise<void>;
  register(ctx: WorkflowBundleContext): void | Promise<void>;
}
