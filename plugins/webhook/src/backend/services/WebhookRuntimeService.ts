/**
 * @module harness-webhook/backend/services/WebhookRuntimeService
 * @description Fire-and-forget webhook rule runtime (`harness-webhooks`).
 * @summary Rules register by id and kind; a dispatched delivery is snapshotted
 * and frozen, then every matching rule runs detached. A rule returning a
 * session request creates and prompts one root session through
 * the workspace registry, session log, presets and agent loop; a rule failure
 * is logged and never stops its siblings.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { isAbsolute } from "node:path";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import type {
  VerifiedWebhookDelivery,
  WebhookModelSelection,
  WebhookRule,
  WebhookSettings,
} from "../../shared/contracts.js";
import {
  WebhookError,
  WebhookValidationError,
} from "../../shared/errors.js";
import { normalizeWebhookSettings } from "../../shared/settings.js";

/** Structural permission preset service dependency. */
export interface WebhookPermissionPresetsLike {
  resolve(name: string): unknown;
  select(sessionId: string, preset: string, ...args: any[]): Promise<unknown>;
}

/** Structural agent preset registry dependency. */
export interface WebhookPresetsLike {
  resolve(id?: string, ...args: any[]): { id?: string };
}

/** Structural workspace registry dependency. */
export interface WebhookWorkspaceRegistryLike {
  create(
    request: { path: string; title?: string },
    ...args: any[]
  ): Promise<{ workspace: { workspaceId: string; path?: string } }>;
  attachSession(
    workspaceId: string,
    sessionId: string,
    ...args: any[]
  ): Promise<unknown>;
}

/** Structural session log dependency. */
export interface WebhookSessionsLike {
  createSession(
    input: Record<string, unknown>,
    ...args: any[]
  ): Promise<{ sessionId: string }>;
}

/** Structural agent loop dependency. */
export interface WebhookAgentsLike {
  runTurn(
    sessionId: string,
    input: string | { content: string; id?: string; message?: Record<string, unknown> },
    options?: Record<string, unknown>,
    ...args: any[]
  ): Promise<unknown>;
}

/** Structural LLM selector dependency resolving the active default model. */
export interface WebhookLlmSelectorLike {
  resolveSelection(requested?: {
    provider?: string;
    model?: string;
  }): { provider?: string; model?: string };
}

/** Dependencies supplied by the webhook bundle. */
export interface WebhookRuntimeDependencies {
  sessions: WebhookSessionsLike;
  agents: WebhookAgentsLike;
  workspaces: WebhookWorkspaceRegistryLike;
  permissions: WebhookPermissionPresetsLike;
  presets: WebhookPresetsLike;
  llm?: WebhookLlmSelectorLike;
  getSettings?: () => WebhookSettings;
  context?: unknown;
}

/** Logger shape stored at initialization. */
export interface WebhookLoggerLike {
  info?(message: string, ...args: any[]): void;
  warn(message: string, ...args: any[]): void;
  debug?(message: string, ...args: any[]): void;
}

interface RuleRegistration {
  readonly rule: WebhookRule;
  readonly controller: AbortController;
  readonly active: Set<Promise<void>>;
  closing: boolean;
  disposal?: Promise<void>;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  try {
    return String(error);
  } catch {
    return "webhook rule failed";
  }
}

function deepFreeze<T>(value: T): T {
  if (Array.isArray(value)) {
    value.forEach((entry) => deepFreeze(entry));
    return Object.freeze(value);
  }
  if (value && typeof value === "object") {
    Object.values(value as Record<string, unknown>).forEach((entry) =>
      deepFreeze(entry)
    );
    return Object.freeze(value);
  }
  return value;
}

function snapshotDelivery<K extends string>(
  delivery: VerifiedWebhookDelivery<K>
): VerifiedWebhookDelivery<K> {
  if (!delivery || typeof delivery !== "object") {
    throw new WebhookValidationError("A webhook delivery must be an object");
  }
  if (typeof delivery.kind !== "string" || delivery.kind.trim().length === 0) {
    throw new WebhookValidationError("webhook delivery kind must be a non-empty string");
  }
  if (typeof delivery.source !== "string" || delivery.source.trim().length === 0) {
    throw new WebhookValidationError("webhook delivery source must be a non-empty string");
  }
  if (
    typeof delivery.deliveryId !== "string" ||
    delivery.deliveryId.trim().length === 0
  ) {
    throw new WebhookValidationError("webhook delivery id must be a non-empty string");
  }
  if (
    typeof delivery.receivedAt !== "number" ||
    !Number.isSafeInteger(delivery.receivedAt) ||
    delivery.receivedAt < 0
  ) {
    throw new WebhookValidationError(
      "webhook delivery receivedAt must be a non-negative safe integer"
    );
  }
  let cloned: VerifiedWebhookDelivery<K>;
  try {
    cloned = JSON.parse(JSON.stringify(delivery)) as VerifiedWebhookDelivery<K>;
  } catch {
    throw new WebhookValidationError("webhook delivery must be lossless JSON");
  }
  if (cloned === undefined || cloned === null) {
    throw new WebhookValidationError("webhook delivery must be lossless JSON");
  }
  return deepFreeze(cloned);
}

function requiredString(record: Record<string, unknown>, field: string): string {
  const value = record[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new WebhookValidationError(
      `webhook Session request ${field} must be a non-empty string`
    );
  }
  return value;
}

interface ResolvedSessionRequest {
  workspacePath: string;
  title: string;
  prompt: string;
  agentPreset: string;
  permissionPreset: string;
  model?: WebhookModelSelection;
}

function resolveSessionRequest(input: unknown): ResolvedSessionRequest {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new WebhookValidationError(
      "webhook rule result must be null or a Session request object"
    );
  }
  const record = input as Record<string, unknown>;
  const workspacePath = requiredString(record, "workspacePath");
  if (!isAbsolute(workspacePath)) {
    throw new WebhookValidationError(
      `webhook Session request workspacePath must be absolute, got ${JSON.stringify(workspacePath)}`
    );
  }
  const title = requiredString(record, "title");
  const prompt = requiredString(record, "prompt");
  const agentPreset = requiredString(record, "agentPreset");
  const permissionPreset = requiredString(record, "permissionPreset");
  let model: WebhookModelSelection | undefined;
  const rawModel = record["model"];
  if (rawModel !== undefined) {
    if (rawModel === null || typeof rawModel !== "object" || Array.isArray(rawModel)) {
      throw new WebhookValidationError("webhook Session request model must be an object");
    }
    const modelRecord = rawModel as Record<string, unknown>;
    const provider = requiredString(modelRecord, "provider");
    const modelId = requiredString(modelRecord, "model");
    const maxTokens = modelRecord["maxTokens"];
    if (
      maxTokens !== undefined &&
      (typeof maxTokens !== "number" ||
        !Number.isSafeInteger(maxTokens) ||
        maxTokens <= 0)
    ) {
      throw new WebhookValidationError(
        "webhook Session request model.maxTokens must be a positive safe integer"
      );
    }
    model = {
      provider,
      model: modelId,
      ...(maxTokens === undefined ? {} : { maxTokens: maxTokens as number }),
    };
  }
  return { workspacePath, title, prompt, agentPreset, permissionPreset, model };
}

/**
 * @description Fire-and-forget webhook rule runtime
 * @class WebhookRuntimeService
 * @extends Service
 * @category Plugins
 */
@service("harness-webhooks")
export class WebhookRuntimeService extends Service {
  private deps?: WebhookRuntimeDependencies;
  private logger?: WebhookLoggerLike;
  private readonly registrations = new Map<string, RuleRegistration>();
  private closing = true;
  private settingsSource?: () => WebhookSettings;

  /**
   * @description Configure the runtime with the host dependencies
   * @param {WebhookRuntimeDependencies} deps - sessions, agents, workspaces and presets.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {function(): Promise<void>} async disposer clearing all rules.
   * @method initialize
   */
  initialize(
    deps: WebhookRuntimeDependencies,
    ...args: MaybeContextualArg<any>[]
  ): () => Promise<void> {
    const { log } = this.logCtx(args, this.initialize);
    this.deps = deps;
    this.logger = log as unknown as WebhookLoggerLike;
    this.settingsSource = deps.getSettings;
    this.closing = false;
    let disposed = false;
    return async () => {
      if (disposed) return;
      disposed = true;
      await this.disposeAll();
    };
  }

  /**
   * @description Read the live webhook settings
   * @return {WebhookSettings} normalized settings.
   * @method getSettings
   */
  getSettings(): WebhookSettings {
    try {
      return normalizeWebhookSettings(this.settingsSource?.());
    } catch {
      return normalizeWebhookSettings(undefined);
    }
  }

  /**
   * @description List the ids of the currently registered rules
   * @return {string[]} registered rule ids in registration order.
   * @method ruleIds
   */
  ruleIds(): string[] {
    return [...this.registrations.keys()];
  }

  /**
   * @description Register one trusted programmatic rule
   * @param {WebhookRule} rule - unique id, provider kind and callback.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {function(): Promise<void>} async disposer aborting and draining the rule.
   * @method register
   */
  register(
    rule: WebhookRule,
    ...args: MaybeContextualArg<any>[]
  ): () => Promise<void> {
    void args;
    if (this.closing) {
      throw new WebhookError("webhook runtime is closing", "WebhookRuleError", 503);
    }
    if (!rule || typeof rule !== "object") {
      throw new WebhookValidationError("A webhook rule must be an object");
    }
    if (typeof rule.id !== "string" || rule.id.trim().length === 0) {
      throw new WebhookValidationError("webhook rule id must be a non-empty string");
    }
    if (typeof rule.kind !== "string" || rule.kind.trim().length === 0) {
      throw new WebhookValidationError(
        `webhook rule "${rule.id}" kind must be a non-empty string`
      );
    }
    if (typeof rule.run !== "function") {
      throw new WebhookValidationError(
        `webhook rule "${rule.id}" requires run()`
      );
    }
    if (this.registrations.has(rule.id)) {
      throw new WebhookError(
        `webhook rule "${rule.id}" is already registered`,
        "WebhookRuleError",
        409
      );
    }
    const registration: RuleRegistration = {
      rule,
      controller: new AbortController(),
      active: new Set(),
      closing: false,
    };
    this.registrations.set(rule.id, registration);
    return async () => {
      await this.disposeRegistration(registration);
    };
  }

  /**
   * @description Dispatch one authenticated delivery to every matching rule
   * @summary Freezes a snapshot of the delivery and starts each matching rule
   * without awaiting it; sibling failures are logged and isolated.
   * @param {VerifiedWebhookDelivery} delivery - authenticated delivery.
   * @return {void}
   * @method dispatch
   */
  dispatch<K extends string>(delivery: VerifiedWebhookDelivery<K>): void {
    if (this.closing) {
      throw new WebhookError("webhook runtime is closing", "WebhookRuleError", 503);
    }
    const snapshot = snapshotDelivery(delivery);
    for (const registration of [...this.registrations.values()]) {
      if (registration.closing || registration.rule.kind !== snapshot.kind) {
        continue;
      }
      const tracked: Promise<void> = Promise.resolve()
        .then(async () => {
          registration.controller.signal.throwIfAborted();
          const request = await registration.rule.run(
            snapshot as Readonly<VerifiedWebhookDelivery>,
            registration.controller.signal
          );
          registration.controller.signal.throwIfAborted();
          if (request !== null && request !== undefined) {
            await this.createSessionFor(snapshot, registration.rule.id, request);
          }
        })
        .catch((error: unknown) => {
          this.logger?.warn(
            `webhook rule "${registration.rule.id}" failed for delivery "${snapshot.deliveryId}": ${errorMessage(error)}`
          );
        })
        .finally(() => {
          registration.active.delete(tracked);
        });
      registration.active.add(tracked);
    }
  }

  private async createSessionFor(
    delivery: Readonly<VerifiedWebhookDelivery>,
    ruleId: string,
    input: unknown
  ): Promise<void> {
    const deps = this.deps;
    if (!deps) {
      throw new WebhookError("webhook runtime is not configured", "WebhookRuleError", 503);
    }
    const request = resolveSessionRequest(input);
    // Validate both presets before touching the workspace or session stores.
    deps.permissions.resolve(request.permissionPreset);
    const preset = deps.presets.resolve(request.agentPreset);
    const presetId = preset?.id ?? request.agentPreset;
    const contextArgs = deps.context === undefined ? [] : [deps.context];
    let modelSelection:
      | { provider: string; model: string }
      | undefined = request.model
      ? { provider: request.model.provider, model: request.model.model }
      : undefined;
    if (!modelSelection && deps.llm) {
      const resolved = deps.llm.resolveSelection();
      if (resolved?.provider && resolved?.model) {
        modelSelection = { provider: resolved.provider, model: resolved.model };
      }
    }
    const workspaceValue = await deps.workspaces.create(
      { path: request.workspacePath, title: request.title },
      ...contextArgs
    );
    const workspaceId = workspaceValue.workspace.workspaceId;
    const sessionId = `webhook-${randomUUID()}`;
    const created = await deps.sessions.createSession(
      {
        sessionId,
        title: request.title,
        workspaceId,
        settings: { agentPreset: presetId },
        ...(modelSelection
          ? { model: modelSelection.model, provider: modelSelection.provider }
          : {}),
      },
      ...contextArgs
    );
    const resolvedSessionId = created?.sessionId ?? sessionId;
    await deps.workspaces.attachSession(
      workspaceId,
      resolvedSessionId,
      ...contextArgs
    );
    await deps.permissions.select(
      resolvedSessionId,
      request.permissionPreset,
      ...contextArgs
    );
    const message = {
      id: `webhook-${randomUUID()}`,
      role: "user",
      content: request.prompt,
      source: {
        kind: "webhook",
        provider: delivery.kind,
        sourceId: delivery.source,
        deliveryId: delivery.deliveryId,
        ruleId,
      },
    };
    // The session is an ordinary conversation from here on: its turn may wait for
    // a person, so neither the rule nor the end of the plugin waits for it.
    void deps.agents
      .runTurn(
        resolvedSessionId,
        { content: request.prompt, message },
        modelSelection ? { model: { ...modelSelection } } : {},
        ...contextArgs
      )
      .catch((error: unknown) => {
        this.logger?.warn(
          `webhook rule "${ruleId}" turn failed for delivery "${delivery.deliveryId}": ${errorMessage(error)}`
        );
      });
  }

  private async disposeRegistration(
    registration: RuleRegistration
  ): Promise<void> {
    if (registration.disposal) return registration.disposal;
    registration.disposal = (async () => {
      registration.closing = true;
      if (this.registrations.get(registration.rule.id) === registration) {
        this.registrations.delete(registration.rule.id);
      }
      registration.controller.abort(
        new Error(`webhook rule "${registration.rule.id}" was disposed`)
      );
      while (registration.active.size > 0) {
        await Promise.allSettled([...registration.active]);
      }
    })();
    return registration.disposal;
  }

  private async disposeAll(): Promise<void> {
    this.closing = true;
    const registrations = [...this.registrations.values()];
    for (const registration of registrations) {
      if (this.registrations.get(registration.rule.id) === registration) {
        this.registrations.delete(registration.rule.id);
      }
      registration.closing = true;
      registration.controller.abort(new Error("webhook runtime disposed"));
    }
    for (const registration of registrations) {
      if (registration.disposal) continue;
      registration.disposal = (async () => {
        while (registration.active.size > 0) {
          await Promise.allSettled([...registration.active]);
        }
      })();
    }
    await Promise.allSettled(
      registrations.map((registration) => registration.disposal!)
    );
  }
}
