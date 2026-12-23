import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError } from "../../../shared/errors";
import { EventBus, SESSION_EVENT_CHANNEL } from "../events/EventBus";
import { COMPACTION_EVENT_TYPE } from "../session/compaction";
import type { SessionEvent } from "../../../shared/session/models";
import type { ToolPostExecutionContext } from "./pipeline";
import type { ToolResult } from "./Tool";

/**
 * @description Fixed marker substituted for every removed tool-result middle
 * @summary Inserted exactly once between the retained head and tail. The marker
 * is part of the emitted budget, so `headChars + marker + tailChars` must fit
 * within `thresholdChars`.
 * @const PRUNE_MARKER
 * @category Tools
 */
export const PRUNE_MARKER = "\n\n[... tool result middle pruned ...]\n\n";

/**
 * @description Low-friction defaults for coding-agent tool output
 * @summary An over-budget result keeps its first 4,096 code points and its last
 * 1,024, joined by {@link PRUNE_MARKER}. Character budgets approximate tokens;
 * the token meter remains the authority for context pressure.
 * @const DEFAULT_TOOL_RESULT_PRUNE_CONFIG
 * @category Tools
 */
export const DEFAULT_TOOL_RESULT_PRUNE_CONFIG: ResolvedToolResultPruneConfig = {
  enabled: true,
  trigger: "compaction",
  thresholdChars: 8_192,
  headChars: 4_096,
  tailChars: 1_024,
};

/**
 * @description When an oversized tool result becomes eligible for pruning
 * @summary - `compaction` prunes only after a compaction trigger qualifies for
 * the owning session (a compaction decision or a durable compaction event).
 * - `always` prunes every over-budget result as it is written.
 * @typedef ToolResultPruneTrigger
 * @category Tools
 */
export type ToolResultPruneTrigger = "compaction" | "always";

/**
 * @description Character-budget policy for deterministic tool-result pruning
 * @interface ToolResultPruneConfig
 * @category Tools
 */
export interface ToolResultPruneConfig {
  enabled?: boolean;
  trigger?: ToolResultPruneTrigger;
  thresholdChars?: number;
  headChars?: number;
  tailChars?: number;
}

/**
 * @description Validated, detached pruning configuration
 * @interface ResolvedToolResultPruneConfig
 * @category Tools
 */
export interface ResolvedToolResultPruneConfig {
  readonly enabled: boolean;
  readonly trigger: ToolResultPruneTrigger;
  readonly thresholdChars: number;
  readonly headChars: number;
  readonly tailChars: number;
}

/**
 * @description Predicate that decides whether a session has a qualifying compaction trigger
 * @summary Receives the owning session id and may be asynchronous (for example,
 * a compaction decision that reads the durable log). When omitted, the pruner
 * falls back to the durable `session/compacted` events it has observed.
 * @typedef ToolResultPrunePredicate
 * @category Tools
 */
export type ToolResultPrunePredicate = (
  sessionId: string
) => boolean | Promise<boolean>;

/**
 * @description Injectable collaborators for the pruner
 * @summary `bus` lets the pruner observe the durable session log without
 * owning persistence. `trigger` is the optional compaction predicate; the
 * pruner never imports the compaction service itself.
 * @interface ToolResultPrunerDependencies
 * @category Tools
 */
export interface ToolResultPrunerDependencies {
  bus?: EventBus;
  trigger?: ToolResultPrunePredicate;
}

/**
 * @description Durable accounting retained alongside a pruned tool result
 * @summary `originalContent` keeps the full pre-prune text recoverable from the
 * same `tool/result` event. The remaining fields make the transform auditable
 * and let replay prove it is looking at an already-pruned result.
 * @interface PrunedResultRecord
 * @category Tools
 */
export interface PrunedResultRecord {
  readonly pruner: "harness-tool-result-pruner";
  readonly version: 1;
  readonly trigger: ToolResultPruneTrigger;
  readonly marker: string;
  readonly originalContent: string;
  readonly originalChars: number;
  readonly prunedChars: number;
}

const CONFIG_KEYS: ReadonlySet<string> = new Set([
  "enabled",
  "trigger",
  "thresholdChars",
  "headChars",
  "tailChars",
]);

const PRUNE_TRIGGERS: readonly ToolResultPruneTrigger[] = [
  "compaction",
  "always",
];

/**
 * @description Count Unicode code points without splitting surrogate pairs
 * @param {string} text - text to measure.
 * @returns {number} the Unicode code-point count.
 * @function codePointLength
 * @category Tools
 */
export function codePointLength(text: string): number {
  return Array.from(text).length;
}

function assertPositiveInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new HarnessError(
      `ToolResultPruneConfig: ${name} (${value}) must be a positive integer`,
      "ToolResultPruneConfigurationError",
      400
    );
  }
}

function assertNonNegativeInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new HarnessError(
      `ToolResultPruneConfig: ${name} (${value}) must be a non-negative integer`,
      "ToolResultPruneConfigurationError",
      400
    );
  }
}

/**
 * @description Resolve and validate a pruning configuration
 * @summary Unknown keys are rejected so a stale setting never silently no-ops.
 * The emitted head, marker, and tail must fit within the threshold, which
 * guarantees every pruned result is both bounded and strictly smaller than its
 * input.
 * @param {ToolResultPruneConfig} [config] - raw configuration.
 * @returns {ResolvedToolResultPruneConfig} a detached, validated configuration.
 * @throws {HarnessError} named `ToolResultPruneConfigurationError` (400).
 * @function resolveToolResultPruneConfig
 * @category Tools
 */
export function resolveToolResultPruneConfig(
  config: ToolResultPruneConfig = {}
): ResolvedToolResultPruneConfig {
  for (const key of Object.keys(config)) {
    if (!CONFIG_KEYS.has(key)) {
      throw new HarnessError(
        `ToolResultPruneConfig: unknown key "${key}" (allowed: enabled, trigger, thresholdChars, headChars, tailChars)`,
        "ToolResultPruneConfigurationError",
        400
      );
    }
  }

  const resolved: ResolvedToolResultPruneConfig = {
    enabled: config.enabled ?? DEFAULT_TOOL_RESULT_PRUNE_CONFIG.enabled,
    trigger: config.trigger ?? DEFAULT_TOOL_RESULT_PRUNE_CONFIG.trigger,
    thresholdChars:
      config.thresholdChars ?? DEFAULT_TOOL_RESULT_PRUNE_CONFIG.thresholdChars,
    headChars: config.headChars ?? DEFAULT_TOOL_RESULT_PRUNE_CONFIG.headChars,
    tailChars: config.tailChars ?? DEFAULT_TOOL_RESULT_PRUNE_CONFIG.tailChars,
  };

  if (typeof resolved.enabled !== "boolean") {
    throw new HarnessError(
      `ToolResultPruneConfig: enabled (${String(resolved.enabled)}) must be a boolean`,
      "ToolResultPruneConfigurationError",
      400
    );
  }
  if (!PRUNE_TRIGGERS.includes(resolved.trigger)) {
    throw new HarnessError(
      `ToolResultPruneConfig: trigger ("${String(resolved.trigger)}") must be "compaction" or "always"`,
      "ToolResultPruneConfigurationError",
      400
    );
  }
  assertPositiveInteger("thresholdChars", resolved.thresholdChars);
  assertNonNegativeInteger("headChars", resolved.headChars);
  assertNonNegativeInteger("tailChars", resolved.tailChars);

  const emittedChars =
    resolved.headChars + codePointLength(PRUNE_MARKER) + resolved.tailChars;
  if (emittedChars > resolved.thresholdChars) {
    throw new HarnessError(
      `ToolResultPruneConfig: headChars + marker + tailChars (${emittedChars}) must be at most thresholdChars (${resolved.thresholdChars})`,
      "ToolResultPruneConfigurationError",
      400
    );
  }

  return Object.freeze({ ...resolved });
}

function blockText(block: Record<string, any>): string {
  return block && block.type === "text" && typeof block.text === "string"
    ? block.text
    : "";
}

/**
 * @description Replay-safe, model-free head/middle/tail tool-result pruning
 * @summary Replaces the middle of an oversized tool result with a fixed marker
 * while retaining a bounded head and tail. Pruning is deterministic and
 * synchronous, never calls a model, and measures Unicode code points so a
 * retained boundary cannot split a surrogate pair. The original text is kept in
 * the result's `meta` on the same durable `tool/result` event, so replay sees
 * the same pruned text and the original stays recoverable.
 *
 * Pruning is gated by a compaction trigger by default: the pruner either calls
 * an injected predicate (`harness-compaction-basic#evaluate`) or, absent one,
 * arms per session when it observes a durable `session/compacted` event. This
 * keeps below-pressure conversations unchanged.
 * @class ToolResultPruner
 * @extends Service
 * @category Tools
 * @example
 * ```typescript
 * const pruner = new ToolResultPruner();
 * const pruned = pruner.pruneResult(result);
 * // pruned.content is bounded; pruned.meta.pruned.originalContent is the input
 * ```
 */
@service("harness-tool-result-pruner")
export class ToolResultPruner extends Service {
  private configValue: ResolvedToolResultPruneConfig = {
    ...DEFAULT_TOOL_RESULT_PRUNE_CONFIG,
  };
  private busRef?: EventBus;
  private triggerPredicate?: ToolResultPrunePredicate;
  private disposer?: () => void;
  private readonly compactedSessions = new Set<string>();
  private readonly callSessions = new Map<string, string>();

  constructor() {
    super();
  }

  /**
   * @description Effective, validated pruning configuration
   * @returns {ResolvedToolResultPruneConfig} the current configuration.
   */
  get config(): ResolvedToolResultPruneConfig {
    return this.configValue;
  }

  /**
   * @description Configure the pruner and subscribe to the durable session log
   * @summary Applies the configuration, installs the optional compaction
   * predicate, and registers a reversible `session/event` observer so
   * compaction events arm their session and tool calls map their call id to the
   * owning session. Calling twice replaces the previous observer.
   * @param {ToolResultPrunerDependencies} [deps] - bus and trigger predicate.
   * @param {ToolResultPruneConfig} [config] - pruning policy.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {function(): void} a disposer that unwinds the subscription.
   * @method
   */
  initialize(
    deps: ToolResultPrunerDependencies = {},
    config: ToolResultPruneConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.dispose();
    this.configValue = resolveToolResultPruneConfig(config);
    this.triggerPredicate = deps.trigger;
    this.busRef = deps.bus;
    if (this.busRef) {
      this.disposer = this.busRef.register(
        SESSION_EVENT_CHANNEL,
        "emit",
        (event: SessionEvent) => this.observeEvent(event),
        ...args
      );
    }
    log.info("Initialized harness tool-result pruner", {
      enabled: this.configValue.enabled,
      trigger: this.configValue.trigger,
      thresholdChars: this.configValue.thresholdChars,
      headChars: this.configValue.headChars,
      tailChars: this.configValue.tailChars,
    });
    return () => this.dispose();
  }

  /**
   * @description Observe one durable session event
   * @summary Tracks `tool/call` identities so a later post-execute result can
   * resolve its owning session, and arms a session when a durable compaction
   * event lands. Safe to call with unrelated or malformed events.
   * @param {SessionEvent} event - the appended session event.
   * @returns {void}
   * @method
   */
  observeEvent(
    event: Pick<SessionEvent, "type" | "payload" | "sessionId">
  ): void {
    if (!event || typeof event.sessionId !== "string" || !event.sessionId) {
      return;
    }
    if (event.type === COMPACTION_EVENT_TYPE) {
      this.compactedSessions.add(event.sessionId);
      return;
    }
    if (event.type !== "tool/call") return;
    const payload = (event.payload ?? {}) as Record<string, any>;
    const callId =
      typeof payload.call?.id === "string"
        ? payload.call.id
        : typeof payload.callId === "string"
          ? payload.callId
          : undefined;
    if (!callId) return;
    this.callSessions.set(callId, event.sessionId);
  }

  /**
   * @description Resolve the owning session for a tool call
   * @param {string} callId - the provider-assigned call identity.
   * @returns {string | undefined} the session id observed for that call.
   * @method
   */
  sessionForCall(callId: string): string | undefined {
    return this.callSessions.get(callId);
  }

  /**
   * @description Measure text content in Unicode code points
   * @summary Non-text content blocks cost zero, mirroring the upstream pruner.
   * @param {string | Array<Record<string, any>>} content - content to measure.
   * @returns {number} total text code points.
   * @method
   */
  measureContent(content: string | Array<Record<string, any>>): number {
    if (typeof content === "string") return codePointLength(content);
    if (!Array.isArray(content)) return 0;
    return content.reduce((total, block) => total + codePointLength(blockText(block)), 0);
  }

  /**
   * @description Prune over-budget text while preserving rich-block order
   * @summary Counts text blocks by Unicode code point, keeps the configured
   * head and tail, and inserts {@link PRUNE_MARKER} once over the removed span.
   * Non-text blocks keep their relative positions. Returns `null` when the
   * content is already within budget.
   * @param {string | Array<Record<string, any>>} content - original content.
   * @returns {string | Array<Record<string, any>> | null} pruned content, or null.
   * @method
   */
  pruneContent(
    content: string | Array<Record<string, any>>
  ): string | Array<Record<string, any>> | null {
    const totalChars = this.measureContent(content);
    if (totalChars <= this.configValue.thresholdChars) return null;
    if (typeof content === "string") return this.pruneText(content);

    const removedStart = this.configValue.headChars;
    const removedEnd = totalChars - this.configValue.tailChars;
    const pruned: Array<Record<string, any>> = [];
    let consumed = 0;
    let markerInserted = false;

    for (const block of content) {
      if (!block || block.type !== "text" || typeof block.text !== "string") {
        pruned.push(block);
        continue;
      }
      const points = Array.from(block.text);
      const blockStart = consumed;
      const blockEnd = blockStart + points.length;
      const headEnd = Math.min(
        points.length,
        Math.max(0, removedStart - blockStart)
      );
      const tailStart = Math.min(
        points.length,
        Math.max(0, removedEnd - blockStart)
      );
      const intersectsRemoved =
        blockStart < removedEnd && blockEnd > removedStart;
      const marker =
        intersectsRemoved && !markerInserted ? PRUNE_MARKER : "";
      if (marker.length > 0) markerInserted = true;
      const text =
        points.slice(0, headEnd).join("") +
        marker +
        points.slice(tailStart).join("");
      if (text.length > 0) pruned.push({ ...block, text });
      consumed = blockEnd;
    }

    if (!markerInserted) {
      throw new HarnessError(
        "tool-result prune: failed to locate the removed text span",
        "ToolResultPruneError",
        500
      );
    }
    const charsAfter = this.measureContent(pruned);
    if (
      charsAfter > this.configValue.thresholdChars ||
      charsAfter >= totalChars
    ) {
      throw new HarnessError(
        "tool-result prune: replacement must be smaller and within threshold",
        "ToolResultPruneError",
        500
      );
    }
    return pruned;
  }

  /**
   * @description Deterministically prune one over-budget string
   * @summary Retains exactly `headChars` leading and `tailChars` trailing
   * Unicode code points around a single marker. Returns `null` when the text is
   * already within budget.
   * @param {string} text - original text.
   * @returns {string | null} the pruned text, or null.
   * @method
   */
  pruneText(text: string): string | null {
    const points = Array.from(text);
    if (points.length <= this.configValue.thresholdChars) return null;
    const head = points.slice(0, this.configValue.headChars).join("");
    const tail =
      this.configValue.tailChars > 0
        ? points.slice(points.length - this.configValue.tailChars).join("")
        : "";
    const pruned = `${head}${PRUNE_MARKER}${tail}`;
    if (codePointLength(pruned) >= points.length) {
      throw new HarnessError(
        "tool-result prune: replacement must be smaller and within threshold",
        "ToolResultPruneError",
        500
      );
    }
    return pruned;
  }

  /**
   * @description Prune one tool result, retaining the original in `meta`
   * @summary Preserves call identity, status, error, timing, and existing
   * metadata. The pruned marker records the original text and size accounting
   * under `meta.pruned`, so the durable event stays both compact and fully
   * recoverable. Idempotent: an already-pruned result returns `null`.
   * @param {ToolResult} result - the normalized result about to be persisted.
   * @returns {ToolResult | null} the pruned clone, or null when unchanged.
   * @method
   */
  pruneResult(result: ToolResult): ToolResult | null {
    if (!result || typeof result.content !== "string") return null;
    const meta = (result.meta ?? {}) as Record<string, any>;
    if (meta.pruned && typeof meta.pruned === "object") return null;
    const prunedContent = this.pruneText(result.content);
    if (prunedContent === null) return null;
    const originalChars = codePointLength(result.content);
    const prunedChars = codePointLength(prunedContent);
    const record: PrunedResultRecord = {
      pruner: "harness-tool-result-pruner",
      version: 1,
      trigger: this.configValue.trigger,
      marker: PRUNE_MARKER,
      originalContent: result.content,
      originalChars,
      prunedChars,
    };
    return {
      ...result,
      content: prunedContent,
      meta: { ...meta, pruned: record },
    };
  }

  /**
   * @description Recover the pre-prune text retained on a pruned result
   * @param {ToolResult} result - a possibly pruned result.
   * @returns {string | undefined} the original text, or undefined.
   * @method
   */
  recoverOriginal(result: ToolResult): string | undefined {
    const record = result?.meta?.pruned as PrunedResultRecord | undefined;
    return typeof record?.originalContent === "string"
      ? record.originalContent
      : undefined;
  }

  /**
   * @description Decide whether a session currently has a qualifying trigger
   * @summary Disabled pruners never trigger. `always` triggers unconditionally.
   * Otherwise the injected predicate wins; without one, only a session with an
   * observed durable compaction event is armed.
   * @param {string} sessionId - the owning session.
   * @returns {Promise<boolean>} true when an over-budget result may be pruned.
   * @method
   */
  async isTriggered(sessionId: string): Promise<boolean> {
    if (!this.configValue.enabled) return false;
    if (this.configValue.trigger === "always") return true;
    if (this.triggerPredicate) {
      return Boolean(await this.triggerPredicate(sessionId));
    }
    return this.compactedSessions.has(sessionId);
  }

  /**
   * @description Post-execute hook body
   * @summary Resolves the owning session from the observed tool call (or an
   * explicit payload session id), checks the compaction trigger, then prunes an
   * over-budget result so it is persisted compact exactly once. Results within
   * budget, untraceable calls, and unarmed sessions pass through untouched.
   * Trigger evaluation failures fail safe: the result is left intact and the
   * failure is logged rather than corrupting the tool outcome.
   * @param {Object} payload - the post-execute payload.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<Object>} the possibly rewritten payload.
   * @method
   */
  async pruneOnPostExecute(
    payload: ToolPostExecutionContext,
    ...args: MaybeContextualArg<any>[]
  ): Promise<ToolPostExecutionContext> {
    const { log } = (await this.logCtx(args, "pruneOnPostExecute", true)).for(
      this.pruneOnPostExecute
    );
    const result = payload?.result;
    if (!result || typeof result.content !== "string") return payload;
    if (this.pruneText(result.content) === null) return payload;

    const sessionId =
      (typeof payload.sessionId === "string" && payload.sessionId) ||
      this.sessionForCall(result.callId) ||
      (typeof payload.call?.id === "string"
        ? this.sessionForCall(payload.call.id)
        : undefined);
    if (!sessionId) {
      log.debug(
        "Skipping tool-result prune: owning session is not traceable from the call"
      );
      return payload;
    }

    let triggered: boolean;
    try {
      triggered = await this.isTriggered(sessionId);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.warn(
        `Skipping tool-result prune: compaction trigger failed for session "${sessionId}": ${message}`
      );
      return payload;
    }
    if (!triggered) return payload;

    const pruned = this.pruneResult(result);
    if (!pruned) return payload;
    log.info(
      `Pruned tool result "${result.callId}" for session "${sessionId}"`,
      {
        charsBefore: codePointLength(result.content),
        charsAfter: codePointLength(pruned.content),
      }
    );
    return { ...payload, result: pruned };
  }

  /**
   * @description Release the session-log subscription and observation state
   * @returns {void}
   * @method
   */
  dispose(): void {
    this.disposer?.();
    this.disposer = undefined;
    this.busRef = undefined;
    this.triggerPredicate = undefined;
    this.compactedSessions.clear();
    this.callSessions.clear();
  }
}
