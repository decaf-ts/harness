import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError } from "../../../shared/errors";
import { EventBus, SESSION_EVENT_CHANNEL } from "../events/EventBus";
import { CHARS_PER_TOKEN } from "../../../shared/session/projections/constants";
import { estimateContent } from "../../../shared/session/projections/tokens";
import type { SessionEvent } from "../../../shared/session/models";
import type { ToolPostExecutionContext } from "./pipeline";
import type { ToolResult } from "./Tool";
import { SpillStore, type SpillKind, type SpillRef } from "./SpillStore";

/**
 * @description Marker inserted between the retained head and tail of a preview
 * @const SPILL_GAP
 * @category Tools
 */
export const SPILL_GAP = "\n\n[...]\n\n";

/**
 * @description Default token budget for a result kept inline
 * @summary An oversized result is spilled to durable storage and replaced by a
 * bounded head/tail preview plus a locator notice. The estimate uses the same
 * four-characters-per-token heuristic as the token meter.
 * @const DEFAULT_SPILL_POLICY_CONFIG
 * @category Tools
 */
export const DEFAULT_SPILL_POLICY_CONFIG: ResolvedSpillPolicyConfig = {
  enabled: true,
  maxInlineTokens: 12_500,
};

/**
 * @description Token-budgeted spill policy configuration
 * @interface SpillPolicyConfig
 * @category Tools
 */
export interface SpillPolicyConfig {
  enabled?: boolean;
  maxInlineTokens?: number;
}

/**
 * @description Validated, detached spill policy configuration
 * @interface ResolvedSpillPolicyConfig
 * @category Tools
 */
export interface ResolvedSpillPolicyConfig {
  readonly enabled: boolean;
  readonly maxInlineTokens: number;
}

/**
 * @description Collaborators for the spill policy
 * @summary `bus` lets the policy attribute a post-execute result to its owning
 * session through observed `tool/call` events; `store` persists the content.
 * @interface SpillPolicyDependencies
 * @category Tools
 */
export interface SpillPolicyDependencies {
  bus?: EventBus;
  store?: SpillStore;
}

/**
 * @description Durable accounting retained alongside a spilled tool result
 * @summary Recorded under `meta.spilled` on the same `tool/result` event so
 * replay sees the bounded preview and the full content stays retrievable.
 * @interface SpilledResultRecord
 * @category Tools
 */
export interface SpilledResultRecord {
  readonly spiller: "harness-spill-policy";
  readonly version: 1;
  readonly locator: string;
  readonly bytes: number;
  readonly kind: SpillKind;
  readonly maxInlineTokens: number;
  readonly omittedBytes: number;
  readonly previewChars: number;
}

interface DetectedSpill {
  kind: SpillKind;
  mimeType?: string;
}

interface BuiltSpill {
  content: string;
  omittedBytes: number;
  previewChars: number;
}

const CONFIG_KEYS: ReadonlySet<string> = new Set([
  "enabled",
  "maxInlineTokens",
]);

/**
 * @description Resolve and validate a spill policy configuration
 * @summary Unknown keys are rejected; `maxInlineTokens` must be a non-negative
 * safe integer. `enabled: false` disables replacement without removing the
 * configured budget.
 * @param {SpillPolicyConfig} [config] - raw configuration.
 * @returns {ResolvedSpillPolicyConfig} a detached, frozen configuration.
 * @throws {HarnessError} named `SpillPolicyConfigurationError` (400).
 * @function resolveSpillPolicyConfig
 * @category Tools
 */
export function resolveSpillPolicyConfig(
  config: SpillPolicyConfig = {}
): ResolvedSpillPolicyConfig {
  for (const key of Object.keys(config)) {
    if (!CONFIG_KEYS.has(key)) {
      throw new HarnessError(
        `SpillPolicyConfig: unknown key "${key}" (allowed: enabled, maxInlineTokens)`,
        "SpillPolicyConfigurationError",
        400
      );
    }
  }
  const resolved: ResolvedSpillPolicyConfig = {
    enabled: config.enabled ?? DEFAULT_SPILL_POLICY_CONFIG.enabled,
    maxInlineTokens:
      config.maxInlineTokens ?? DEFAULT_SPILL_POLICY_CONFIG.maxInlineTokens,
  };
  if (typeof resolved.enabled !== "boolean") {
    throw new HarnessError(
      `SpillPolicyConfig: enabled (${String(resolved.enabled)}) must be a boolean`,
      "SpillPolicyConfigurationError",
      400
    );
  }
  if (
    !Number.isSafeInteger(resolved.maxInlineTokens) ||
    resolved.maxInlineTokens < 0
  ) {
    throw new HarnessError(
      `SpillPolicyConfig: maxInlineTokens (${String(
        resolved.maxInlineTokens
      )}) must be a non-negative integer`,
      "SpillPolicyConfigurationError",
      400
    );
  }
  return Object.freeze({ ...resolved });
}

function detectSpill(content: string, meta: Record<string, any>): DetectedSpill {
  const dataUrl = /^data:(image\/[a-z0-9.+-]+);base64,/i.exec(content);
  if (dataUrl) {
    return { kind: "image", mimeType: dataUrl[1] };
  }
  const metaKind = meta?.kind;
  const metaMime = meta?.mimeType;
  if (
    metaKind === "image" ||
    (typeof metaMime === "string" && /^image\//i.test(metaMime))
  ) {
    return {
      kind: "image",
      mimeType: typeof metaMime === "string" ? metaMime : undefined,
    };
  }
  return { kind: "text" };
}

function imageBytesEstimate(content: string): number {
  const dataUrl = /^data:[^,]*,/i.exec(content);
  const base64 = dataUrl ? content.slice(dataUrl[0].length) : content;
  return Math.ceil((base64.length * 3) / 4);
}

function estimateSpillTokens(kind: SpillKind, content: string): number {
  if (kind === "image") {
    return Math.ceil(imageBytesEstimate(content) / CHARS_PER_TOKEN);
  }
  return estimateContent(content);
}

function sliceHead(text: string, max: number): string {
  let cut = Math.min(text.length, Math.max(0, max));
  if (cut > 0 && cut < text.length) {
    const previous = text.charCodeAt(cut - 1);
    const current = text.charCodeAt(cut);
    if (
      previous >= 0xd800 &&
      previous <= 0xdbff &&
      current >= 0xdc00 &&
      current <= 0xdfff
    ) {
      cut -= 1;
    }
  }
  return text.slice(0, cut);
}

function sliceTail(text: string, max: number): string {
  let cut = Math.max(0, text.length - Math.max(0, max));
  if (cut > 0 && cut < text.length) {
    const previous = text.charCodeAt(cut - 1);
    const current = text.charCodeAt(cut);
    if (
      previous >= 0xd800 &&
      previous <= 0xdbff &&
      current >= 0xdc00 &&
      current <= 0xdfff
    ) {
      cut += 1;
    }
  }
  return text.slice(cut);
}

function formatNotice(
  kind: SpillKind,
  ref: SpillRef,
  omittedBytes: number
): string {
  const subject =
    kind === "image"
      ? `Image omitted (${ref.bytes} bytes)`
      : `Omitted ${omittedBytes} bytes`;
  return `(${subject}. Full formatted result stored at: ${ref.locator}. ${ref.retrievalHint})`;
}

function buildSpilledContent(
  kind: SpillKind,
  content: string,
  ref: SpillRef,
  maxInlineTokens: number
): BuiltSpill | null {
  if (kind === "image") {
    const notice = formatNotice(kind, ref, ref.bytes);
    return estimateContent(notice) <= maxInlineTokens
      ? { content: notice, omittedBytes: ref.bytes, previewChars: 0 }
      : null;
  }

  if (maxInlineTokens <= 0) return null;
  const totalBytes = ref.bytes;
  const minimalNoticeChars = formatNotice(kind, ref, 0).length;
  let availableChars =
    maxInlineTokens * CHARS_PER_TOKEN -
    minimalNoticeChars -
    SPILL_GAP.length;
  if (availableChars <= 0) return null;

  for (;;) {
    const half = Math.floor(availableChars / 2);
    const head = sliceHead(content, half);
    const tail = sliceTail(content, half);
    const omittedBytes = totalBytes - Buffer.byteLength(head + tail, "utf8");
    const rendered = `${head}${SPILL_GAP}${tail}\n\n${formatNotice(
      kind,
      ref,
      omittedBytes
    )}`;
    if (estimateContent(rendered) <= maxInlineTokens) {
      return {
        content: rendered,
        omittedBytes,
        previewChars: head.length + tail.length,
      };
    }
    if (availableChars <= 0) return null;
    availableChars = Math.max(0, availableChars - 8);
  }
}

/**
 * @description Token-budgeted spill decision and post-execute replacement
 * @summary Persists an over-budget tool result to the {@link SpillStore} and
 * replaces it with a bounded head/tail preview plus a locator notice. The full
 * content stays retrievable from the locator, and the durable `tool/result`
 * keeps the spill accounting under `meta.spilled`. Within-budget results,
 * already-spilled results, and failed saves pass through untouched.
 * @class SpillPolicy
 * @extends Service
 * @category Tools
 * @example
 * ```typescript
 * const store = new SpillStore();
 * store.initialize({}, { root: "/tmp/spill" });
 * const policy = new SpillPolicy();
 * policy.initialize({ bus, store }, { maxInlineTokens: 100 });
 * // The base bundle subscribes policy.spillOnPostExecute to tools/post-execute.
 * ```
 */
@service("harness-spill-policy")
export class SpillPolicy extends Service {
  private configValue: ResolvedSpillPolicyConfig = {
    ...DEFAULT_SPILL_POLICY_CONFIG,
  };
  private storeRef?: SpillStore;
  private busRef?: EventBus;
  private disposer?: () => void;
  private readonly callSessions = new Map<string, string>();

  constructor() {
    super();
  }

  /**
   * @description Effective, validated policy configuration
   * @returns {ResolvedSpillPolicyConfig} the current configuration.
   */
  get config(): ResolvedSpillPolicyConfig {
    return this.configValue;
  }

  /**
   * @description Configure the policy and observe tool-call identities
   * @summary Installs the store, applies the configuration, and registers a
   * reversible `session/event` observer so a later post-execute result can
   * resolve its owning session from the observed `tool/call`. Calling twice
   * replaces the previous observer.
   * @param {SpillPolicyDependencies} deps - store and optional event bus.
   * @param {SpillPolicyConfig} [config] - enabled flag and inline token budget.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {function(): void} a disposer that unwinds the subscription.
   * @method
   */
  initialize(
    deps: SpillPolicyDependencies = {},
    config: SpillPolicyConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.dispose();
    this.configValue = resolveSpillPolicyConfig(config);
    this.storeRef = deps.store;
    this.busRef = deps.bus;
    if (this.busRef) {
      this.disposer = this.busRef.register(
        SESSION_EVENT_CHANNEL,
        "emit",
        (event: SessionEvent) => this.observeEvent(event),
        ...args
      );
    }
    log.info("Initialized harness spill policy", {
      enabled: this.configValue.enabled,
      maxInlineTokens: this.configValue.maxInlineTokens,
    });
    return () => this.dispose();
  }

  /**
   * @description Observe one durable session event
   * @summary Tracks `tool/call` identities so a post-execute result can resolve
   * its owning session. Unrelated or malformed events are ignored.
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
   * @description Resolve the owning session observed for a tool call
   * @param {string} callId - the provider-assigned call identity.
   * @returns {string | undefined} the session id, when observed.
   * @method
   */
  sessionForCall(callId: string): string | undefined {
    return this.callSessions.get(callId);
  }

  /**
   * @description Estimated token cost of one tool result
   * @summary Text uses the shared four-characters-per-token estimate; images
   * estimate from their decoded byte length.
   * @param {ToolResult} result - the result to measure.
   * @returns {number} the estimated token count.
   * @method
   */
  estimateResultTokens(result: ToolResult): number {
    if (!result || typeof result.content !== "string") return 0;
    const detected = detectSpill(
      result.content,
      (result.meta ?? {}) as Record<string, any>
    );
    return estimateSpillTokens(detected.kind, result.content);
  }

  /**
   * @description Spill one over-budget result, or return `null`
   * @summary Saves the full content to the store and returns a bounded
   * replacement carrying `meta.spilled`. Within-budget, already-spilled, and
   * unreadable results return `null`. Storage failures propagate so the caller
   * can decide whether to degrade.
   * @param {ToolResult} result - the normalized result to consider.
   * @param {string} sessionId - the owning session for the storage namespace.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<ToolResult | null>} the spilled result, or null.
   * @throws {HarnessError} when no store is configured or the save fails.
   * @method
   */
  async spillResult(
    result: ToolResult,
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ToolResult | null> {
    const { log } = (await this.logCtx(args, "spillResult", true)).for(
      this.spillResult
    );
    if (!result || typeof result.content !== "string") return null;
    if (!this.configValue.enabled) return null;
    const meta = (result.meta ?? {}) as Record<string, any>;
    if (meta.spilled && typeof meta.spilled === "object") return null;

    const detected = detectSpill(result.content, meta);
    const tokens = estimateSpillTokens(detected.kind, result.content);
    if (tokens <= this.configValue.maxInlineTokens) return null;
    if (!this.storeRef) {
      throw new HarnessError(
        "A spill store must be initialized before spilling",
        "SpillPolicyError",
        500
      );
    }

    const ref = await this.storeRef.save(
      {
        owner: { sessionId },
        source: {
          kind: "tool",
          toolName: result.name || "tool",
          callId: result.callId || "call",
          label: "result",
        },
        suggestedName: `${result.name || "tool"}.${
          detected.kind === "image" ? "img" : "txt"
        }`,
        content: result.content,
        kind: detected.kind,
        mimeType: detected.mimeType,
      },
      ...args
    );

    const built = buildSpilledContent(
      detected.kind,
      result.content,
      ref,
      this.configValue.maxInlineTokens
    );
    if (!built) {
      log.warn(
        `Spill notice for result "${result.callId}" exceeds maxInlineTokens (${this.configValue.maxInlineTokens})`
      );
      return null;
    }
    const record: SpilledResultRecord = {
      spiller: "harness-spill-policy",
      version: 1,
      locator: ref.locator,
      bytes: ref.bytes,
      kind: detected.kind,
      maxInlineTokens: this.configValue.maxInlineTokens,
      omittedBytes: built.omittedBytes,
      previewChars: built.previewChars,
    };
    return {
      ...result,
      content: built.content,
      meta: { ...meta, spilled: record },
    };
  }

  /**
   * @description Post-execute hook body
   * @summary Resolves the owning session, spills an over-budget result, and
   * rewrites the payload so the durable `tool/result` stores the bounded
   * preview. Any failure to attribute or persist leaves the original result
   * intact rather than turning a successful tool call into an error.
   * @param {ToolPostExecutionContext} payload - the post-execute payload.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<ToolPostExecutionContext>} the possibly rewritten payload.
   * @method
   */
  async spillOnPostExecute(
    payload: ToolPostExecutionContext,
    ...args: MaybeContextualArg<any>
  ): Promise<ToolPostExecutionContext> {
    const { log } = (await this.logCtx(args, "spillOnPostExecute", true)).for(
      this.spillOnPostExecute
    );
    const result = payload?.result;
    if (!result || result.isError) return payload;

    const sessionId =
      (typeof payload.sessionId === "string" && payload.sessionId) ||
      this.sessionForCall(result.callId) ||
      (typeof payload.call?.id === "string"
        ? this.sessionForCall(payload.call.id)
        : undefined) ||
      `call-${result.callId || "unknown"}`;

    try {
      const spilled = await this.spillResult(result, sessionId, ...args);
      if (!spilled) return payload;
      const record = spilled.meta?.spilled as SpilledResultRecord | undefined;
      log.info(
        `Spilled oversized tool result "${result.callId}" for session "${sessionId}"`,
        { locator: record?.locator, kind: record?.kind, bytes: record?.bytes }
      );
      return { ...payload, result: spilled };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.warn(
        `Skipping spill for tool result "${result.callId}": ${message}`
      );
      return payload;
    }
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
    this.storeRef = undefined;
    this.callSessions.clear();
  }
}
