import { HarnessError } from "../errors";
import { LLM_MODEL_CATALOG } from "../llm/models";
import type { LlmMessage, LlmRole, SessionEvent } from "./models";
import { deriveMessageFromEvent } from "./models";

export const CHARS_PER_TOKEN = 4;
export const BLOCK_OVERHEAD = 4;
export const ROLE_OVERHEAD = 4;
export const DEFAULT_CONTEXT_WINDOW = 1_048_576;

export const MODEL_CONTEXT_WINDOWS: Record<string, number> = {
  "deepseek-chat": 1_048_576,
  "deepseek-reasoner": 1_048_576,
  ...Object.fromEntries(
    LLM_MODEL_CATALOG.map((model) => [model.id, model.contextWindow])
  ),
  "deepseek-v4.1-flash": 1_048_576,
  "mock-model": 131_072,
  "gpt-5-mini": 400_000,
};

export interface TokenUsageBuckets {
  inputTokens: number;
  outputTokens: number;
  totalTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
}

export interface TokenUsageProjection {
  uncachedInputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface TokenSurfaceNode {
  seq: number;
  role: LlmRole;
  tokens: number;
  heuristicTokens: number;
}

export type TokenMeasurementBaseline =
  | { kind: "none"; tokens: 0 }
  | { kind: "estimated"; tokens: number }
  | {
      kind: "usage";
      tokens: number;
      usage: Readonly<TokenUsageBuckets>;
    };

export interface TokenMeasurement {
  logRevision: number;
  model?: string;
  baseline: TokenMeasurementBaseline;
  surfaceDeltaTokens: number;
  totalTokens: number;
  surfaceTokens: number;
  nodes: readonly TokenSurfaceNode[];
}

export interface ContextPressureProjection {
  pressureTokens?: number;
  projectedTokens?: number;
  contextWindow?: number;
  occupancy?: number;
}

export interface SessionPressureProjection extends ContextPressureProjection {
  sessionId: string;
  model?: string;
  surfaceTokens: number;
  logRevision: number;
  usage: TokenUsageProjection;
}

export interface ToolSchemaLike {
  name?: string;
  description?: string;
  parameters?: unknown;
  [key: string]: unknown;
}

export interface TokenMeterRequestHeader {
  provider?: string;
  model?: string;
  system?: string;
  tools?: readonly ToolSchemaLike[];
  prefix?: boolean;
}

export interface ProjectSessionOptions {
  sessionId: string;
  model?: string;
  /** Turn known to run now: a turn that starts after it does not replace it. */
  liveTurnId?: string;
}

/**
 * @description The turn an event belongs to
 * @summary Read from `turnId`, or from a `stepId` (`<turnId>:<step>`). A user message and a tool result name
 * neither.
 * @param {Pick<SessionEvent, "payload">} event - durable session event.
 * @return {string | undefined} the turn id, or `undefined` when the event does not tell.
 * @function eventTurnId
 * @category Session
 */
export function eventTurnId(
  event: Pick<SessionEvent, "payload">
): string | undefined {
  const { turnId, stepId } = (event.payload ?? {}) as Record<string, unknown>;
  if (typeof turnId === "string" && turnId.length > 0) return turnId;
  const cut = typeof stepId === "string" ? stepId.lastIndexOf(":") : -1;
  return cut > 0 ? (stepId as string).slice(0, cut) : undefined;
}

interface UsageSample {
  routeKey: string;
  usage: TokenUsageBuckets;
  pressureTokens: number;
  sampledSurfaceTokens: number;
  model?: string;
}

interface AnchoredUsage {
  routeKey: string;
  usage: TokenUsageBuckets;
  anchorSurfaceTokens: number;
}

function toFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function toPositiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : undefined;
}

function asUsage(value: unknown): TokenUsageBuckets | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const inputTokens = toFiniteNumber(record["inputTokens"]);
  const outputTokens = toFiniteNumber(record["outputTokens"]);
  if (inputTokens === undefined || outputTokens === undefined) {
    return undefined;
  }
  const usage: TokenUsageBuckets = { inputTokens, outputTokens };
  const totalTokens = toFiniteNumber(record["totalTokens"]);
  if (totalTokens !== undefined) usage.totalTokens = totalTokens;
  const cacheReadTokens = toFiniteNumber(record["cacheReadTokens"]);
  if (cacheReadTokens !== undefined) usage.cacheReadTokens = cacheReadTokens;
  const cacheWriteTokens = toFiniteNumber(record["cacheWriteTokens"]);
  if (cacheWriteTokens !== undefined) usage.cacheWriteTokens = cacheWriteTokens;
  const reasoningTokens = toFiniteNumber(record["reasoningTokens"]);
  if (reasoningTokens !== undefined) usage.reasoningTokens = reasoningTokens;
  return usage;
}

export function usageTokens(usage: TokenUsageBuckets): number {
  return (
    usage.inputTokens +
    (usage.cacheReadTokens ?? 0) +
    (usage.cacheWriteTokens ?? 0) +
    usage.outputTokens
  );
}

export function pressureFromUsage(usage: TokenUsageBuckets): number {
  return (
    usage.inputTokens +
    (usage.cacheReadTokens ?? 0) +
    (usage.cacheWriteTokens ?? 0)
  );
}

export function zeroUsageProjection(): TokenUsageProjection {
  return {
    uncachedInputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
}

function bucketize(usage: TokenUsageBuckets): TokenUsageProjection {
  return {
    uncachedInputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cacheReadTokens: usage.cacheReadTokens ?? 0,
    cacheWriteTokens: usage.cacheWriteTokens ?? 0,
  };
}

function addUsageProjection(
  totals: TokenUsageProjection,
  next: TokenUsageProjection,
  previous?: TokenUsageProjection
): TokenUsageProjection {
  return {
    uncachedInputTokens:
      totals.uncachedInputTokens -
      (previous?.uncachedInputTokens ?? 0) +
      next.uncachedInputTokens,
    outputTokens:
      totals.outputTokens - (previous?.outputTokens ?? 0) + next.outputTokens,
    cacheReadTokens:
      totals.cacheReadTokens -
      (previous?.cacheReadTokens ?? 0) +
      next.cacheReadTokens,
    cacheWriteTokens:
      totals.cacheWriteTokens -
      (previous?.cacheWriteTokens ?? 0) +
      next.cacheWriteTokens,
  };
}

function estimateBlock(block: Record<string, any>): number {
  switch (block["type"]) {
    case "text":
    case "reasoning": {
      const text = typeof block["text"] === "string" ? block["text"] : "";
      return Math.ceil(text.length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD;
    }
    case "tool-call": {
      const name = typeof block["name"] === "string" ? block["name"] : "";
      const args = typeof block["arguments"] === "string" ? block["arguments"] : "";
      return (
        Math.ceil(name.length / CHARS_PER_TOKEN) +
        Math.ceil(args.length / CHARS_PER_TOKEN) +
        BLOCK_OVERHEAD
      );
    }
    default:
      return (
        BLOCK_OVERHEAD +
        Math.ceil(JSON.stringify(block).length / CHARS_PER_TOKEN)
      );
  }
}

function estimateStringContent(content: string): number {
  return content.length === 0 ? 0 : Math.ceil(content.length / CHARS_PER_TOKEN);
}

function estimateBlockContent(
  content: ReadonlyArray<Record<string, any>>
): number {
  let tokens = 0;
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    tokens += estimateBlock(block);
  }
  return tokens;
}

export function estimateContent(
  content: LlmMessage["content"] | undefined
): number {
  if (content === undefined || content === null) return 0;
  if (typeof content === "string") return estimateStringContent(content);
  if (!Array.isArray(content)) return 0;
  return estimateBlockContent(content);
}

export function estimateSystemMessage(message: LlmMessage): number {
  const content = message.content;
  if (typeof content === "string") {
    const trimmed = content.trim();
    return trimmed.length === 0
      ? 0
      : Math.ceil(trimmed.length / CHARS_PER_TOKEN) + ROLE_OVERHEAD;
  }
  if (!Array.isArray(content)) return 0;
  let characters = 0;
  for (const block of content) {
    const text =
      block?.["type"] === "text" && typeof block["text"] === "string"
        ? block["text"].trim()
        : JSON.stringify(block);
    if (!text || text.length === 0) continue;
    if (characters > 0) characters += 2;
    characters += text.length;
  }
  return characters === 0
    ? 0
    : Math.ceil(characters / CHARS_PER_TOKEN) + ROLE_OVERHEAD;
}

export function estimateMessage(message: LlmMessage): number {
  if (message.role === "system") return estimateSystemMessage(message);
  return estimateContent(message.content) + ROLE_OVERHEAD;
}

export function estimateToolsTokens(
  header: TokenMeterRequestHeader | undefined
): number {
  if (!header?.tools || header.tools.length === 0) return 0;
  return (
    Math.ceil(JSON.stringify(header.tools).length / CHARS_PER_TOKEN) +
    BLOCK_OVERHEAD
  );
}

export function resolveContextWindow(model?: string): number {
  if (!model) return DEFAULT_CONTEXT_WINDOW;
  return MODEL_CONTEXT_WINDOWS[model] ?? DEFAULT_CONTEXT_WINDOW;
}

export function configureContextWindow(model: string, contextWindow: number): void {
  if (!model) {
    throw new HarnessError(
      "A model id is required to configure its context window"
    );
  }
  const capacity = toPositiveInteger(contextWindow);
  if (capacity === undefined) {
    throw new HarnessError(
      `Context window for model "${model}" must be a positive integer`
    );
  }
  MODEL_CONTEXT_WINDOWS[model] = capacity;
}

export function canonicalHeaderKey(
  header: TokenMeterRequestHeader | undefined
): string {
  if (!header) return "";
  return JSON.stringify({
    provider: header.provider ?? "",
    model: header.model ?? "",
    system: header.system ?? "",
    prefix: header.prefix ?? false,
    tools: header.tools ?? [],
  });
}

export class SessionProjectionFold {
  private readonly sessionId: string;
  private consumedSeq = 0;
  private readonly nodes: TokenSurfaceNode[] = [];
  private surfaceTokenCount = 0;
  private header: TokenMeterRequestHeader | undefined;
  private headerKey = "";
  private modelValue: string | undefined;
  private explicitContextWindow: number | undefined;
  private totals: TokenUsageProjection = zeroUsageProjection();
  private readonly usageSamples = new Map<string, TokenUsageProjection>();
  private lastUsage: UsageSample | undefined;
  private anchored: AnchoredUsage | undefined;
  private currentStepKey: string | undefined;

  constructor(sessionId: string, model?: string) {
    if (!sessionId) {
      throw new HarnessError(
        "A session id is required to build a token projection"
      );
    }
    this.sessionId = sessionId;
    this.modelValue = model;
  }

  get logRevision(): number {
    return this.consumedSeq;
  }

  get model(): string | undefined {
    return this.modelValue;
  }

  setModel(model?: string): void {
    if (typeof model === "string" && model.length > 0) {
      this.modelValue = model;
    }
  }

  private routeKey(): string {
    if (this.headerKey) return this.headerKey;
    return canonicalHeaderKey(
      this.modelValue ? { model: this.modelValue } : undefined
    );
  }

  private effectiveContextWindow(): number {
    return this.explicitContextWindow ?? resolveContextWindow(this.modelValue);
  }

  apply(event: SessionEvent): void {
    if (!event || typeof event.seq !== "number") return;
    if (event.seq !== this.consumedSeq) return;
    const payload = (event.payload ?? {}) as Record<string, any>;

    switch (event.type) {
      case "turn/start":
      case "step/start": {
        if (typeof payload["model"] === "string" && payload["model"].length > 0) {
          this.modelValue = payload["model"];
        }
        if (event.type === "step/start") {
          const stepId =
            typeof payload["stepId"] === "string"
              ? payload["stepId"]
              : typeof payload["step"] === "number"
                ? `${payload["turnId"] ?? ""}:${payload["step"]}`
                : undefined;
          if (stepId) this.currentStepKey = stepId;
        }
        break;
      }
      case "request/header": {
        const header = payload["header"] as
          | TokenMeterRequestHeader
          | undefined;
        if (header && typeof header === "object") {
          this.header = header;
          this.headerKey = canonicalHeaderKey(header);
          if (typeof header.model === "string" && header.model.length > 0) {
            this.modelValue = header.model;
          }
        }
        break;
      }
      case "request/context": {
        const contextWindow = toPositiveInteger(payload["contextWindow"]);
        if (contextWindow !== undefined) {
          this.explicitContextWindow = contextWindow;
        }
        break;
      }
      default:
        break;
    }

    const message = deriveMessageFromEvent(event);
    const isAssistant = event.type === "assistant/message";
    const usage = isAssistant ? asUsage(payload["usage"]) : undefined;
    const sampledSurfaceTokens = this.surfaceTokenCount;

    if (message) {
      const tokens = estimateMessage(message);
      this.nodes.push({
        seq: event.seq,
        role: message.role,
        tokens,
        heuristicTokens: tokens,
      });
      this.surfaceTokenCount += tokens;
    }

    if (isAssistant && usage !== undefined) {
      const routeKey = this.routeKey();
      const stepKey =
        typeof payload["stepId"] === "string"
          ? payload["stepId"]
          : this.currentStepKey ?? `seq:${event.seq}`;
      const buckets = bucketize(usage);
      const previous = this.usageSamples.get(stepKey);
      this.totals = addUsageProjection(this.totals, buckets, previous);
      this.usageSamples.set(stepKey, buckets);
      this.lastUsage = {
        routeKey,
        usage,
        pressureTokens: pressureFromUsage(usage),
        sampledSurfaceTokens,
        model: this.modelValue,
      };
      this.anchored = {
        routeKey,
        usage,
        anchorSurfaceTokens: this.surfaceTokenCount,
      };
    }

    this.consumedSeq = Math.max(this.consumedSeq, event.seq + 1);
  }

  measure(header?: TokenMeterRequestHeader): TokenMeasurement {
    const effectiveHeader = header ?? this.header;
    const routeKey = header
      ? canonicalHeaderKey(header)
      : this.routeKey();
    const toolsTokens = estimateToolsTokens(effectiveHeader);

    let baseline: TokenMeasurementBaseline;
    let surfaceDeltaTokens = 0;
    if (this.anchored && this.anchored.routeKey === routeKey) {
      baseline = {
        kind: "usage",
        tokens: usageTokens(this.anchored.usage),
        usage: { ...this.anchored.usage },
      };
      surfaceDeltaTokens =
        this.surfaceTokenCount - this.anchored.anchorSurfaceTokens;
    } else if (this.surfaceTokenCount === 0 && toolsTokens === 0) {
      baseline = { kind: "none", tokens: 0 };
    } else {
      baseline = {
        kind: "estimated",
        tokens: toolsTokens + this.surfaceTokenCount,
      };
    }

    return {
      logRevision: this.consumedSeq,
      ...(this.modelValue ? { model: this.modelValue } : {}),
      baseline,
      surfaceDeltaTokens,
      totalTokens: Math.max(0, baseline.tokens + surfaceDeltaTokens),
      surfaceTokens: this.surfaceTokenCount,
      nodes: this.nodes.map((node) => ({ ...node })),
    };
  }

  pressure(): SessionPressureProjection {
    const contextWindow = this.effectiveContextWindow();
    const projectedTokens = this.lastUsage
      ? Math.max(
          0,
          this.lastUsage.pressureTokens +
            (this.surfaceTokenCount - this.lastUsage.sampledSurfaceTokens)
        )
      : estimateToolsTokens(this.header) + this.surfaceTokenCount;
    return {
      sessionId: this.sessionId,
      ...(this.modelValue ? { model: this.modelValue } : {}),
      surfaceTokens: this.surfaceTokenCount,
      logRevision: this.consumedSeq,
      usage: { ...this.totals },
      ...(this.lastUsage
        ? { pressureTokens: this.lastUsage.pressureTokens }
        : {}),
      projectedTokens,
      contextWindow,
      occupancy: contextWindow > 0 ? projectedTokens / contextWindow : 0,
    };
  }

  snapshot(): {
    measurement: TokenMeasurement;
    pressure: SessionPressureProjection;
  } {
    return { measurement: this.measure(), pressure: this.pressure() };
  }
}

export function projectSessionEvents(
  events: readonly SessionEvent[],
  options: ProjectSessionOptions
): {
  measurement: TokenMeasurement;
  pressure: SessionPressureProjection;
} {
  const fold = new SessionProjectionFold(options.sessionId, options.model);
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  for (const event of ordered) {
    fold.apply(event);
  }
  return fold.snapshot();
}

/**
 * @description Whole-session conversation counters and wall times
 * @summary Folds the complete durable log so figures are independent of how
 * much history a caller has paged in. Every field starts at zero and only
 * advances from events that actually carry the boundary it measures.
 * `turns`/`steps` count started lifecycles; the `*Completed` counters count
 * their closing events, so an interrupted turn is visible rather than hidden.
 * @interface SessionStatsProjection
 * @category Session
 */
export interface SessionStatsProjection {
  sessionId: string;
  /** `turn/start` events observed. */
  turns: number;
  /** `turn/end` events observed. */
  turnsCompleted: number;
  /** `step/start` events observed. */
  steps: number;
  /** `step/end` events observed. */
  stepsCompleted: number;
  /** Messages the model would replay, per {@link deriveMessageFromEvent}. */
  messages: number;
  userMessages: number;
  assistantMessages: number;
  toolMessages: number;
  /** `tool/call` events observed. */
  toolCalls: number;
  /** `tool/result` events observed. */
  toolResults: number;
  /** Summed provider input tokens reported on assistant messages. */
  inputTokens: number;
  /** Summed provider output tokens reported on assistant messages. */
  outputTokens: number;
  /** Provider input + output tokens (cache buckets are reported separately). */
  totalUsageTokens: number;
  /** Summed `step/start` -> `assistant/message` wall time, in milliseconds. */
  llmMs: number;
  /** Summed `tool/call` -> `tool/result` wall time matched by call id, in milliseconds. */
  toolMs: number;
  /** `lastSeq - firstSeq` in wall-clock milliseconds between the tail and head events. */
  durationMs: number;
  /** Lowest observed event seq, or -1 for an empty log. */
  firstSeq: number;
  /** Highest observed event seq, or -1 for an empty log. */
  lastSeq: number;
  /** Number of contiguous events consumed by the fold. */
  logRevision: number;
}

function asFiniteDuration(start: number, end: number): number {
  const delta = end - start;
  return Number.isFinite(delta) && delta > 0 ? delta : 0;
}

function stepKeyOf(
  payload: Record<string, any>,
  fallback?: string
): string | undefined {
  if (typeof payload["stepId"] === "string" && payload["stepId"].length > 0) {
    return payload["stepId"];
  }
  if (typeof payload["step"] === "number" && Number.isFinite(payload["step"])) {
    const turnId =
      typeof payload["turnId"] === "string"
        ? payload["turnId"]
        : typeof payload["turn"] === "number"
          ? String(payload["turn"])
          : "";
    return `${turnId}:${payload["step"]}`;
  }
  return fallback;
}

function callIdOf(payload: Record<string, any>): string | undefined {
  const call = payload["call"] as Record<string, any> | undefined;
  if (call && typeof call["id"] === "string" && call["id"].length > 0) {
    return call["id"];
  }
  if (typeof payload["callId"] === "string" && payload["callId"].length > 0) {
    return payload["callId"];
  }
  return undefined;
}

/**
 * @description Deterministic fold of a session log into conversation statistics
 * @summary Applies contiguous events in sequence order. Provider usage is
 * reused when reported; wall times only accrue when both boundaries exist, so
 * a partial or interrupted step never produces a fabricated duration.
 * @class SessionStatsFold
 * @category Session
 */
export class SessionStatsFold {
  private readonly sessionId: string;
  private consumedSeq = 0;
  private turns = 0;
  private turnsCompleted = 0;
  private steps = 0;
  private stepsCompleted = 0;
  private messages = 0;
  private userMessages = 0;
  private assistantMessages = 0;
  private toolMessages = 0;
  private toolCalls = 0;
  private toolResults = 0;
  private inputTokens = 0;
  private outputTokens = 0;
  private llmMs = 0;
  private toolMs = 0;
  private firstSeq = -1;
  private lastSeq = -1;
  private firstEventTs: number | undefined;
  private lastEventTs: number | undefined;
  private currentStepKey: string | undefined;
  private readonly openSteps = new Map<string, number>();
  private readonly pendingCalls = new Map<string, number>();

  constructor(sessionId: string) {
    if (!sessionId) {
      throw new HarnessError(
        "A session id is required to build session statistics"
      );
    }
    this.sessionId = sessionId;
  }

  get logRevision(): number {
    return this.consumedSeq;
  }

  apply(event: SessionEvent): void {
    if (!event || typeof event.seq !== "number") return;
    if (event.seq !== this.consumedSeq) return;
    const payload = (event.payload ?? {}) as Record<string, any>;
    const ts = Number.isFinite(event.ts) ? event.ts : 0;

    if (this.firstSeq === -1) {
      this.firstSeq = event.seq;
      this.firstEventTs = ts;
    }
    this.lastSeq = event.seq;
    this.lastEventTs = ts;

    switch (event.type) {
      case "turn/start":
        this.turns += 1;
        break;
      case "turn/end":
        this.turnsCompleted += 1;
        this.pendingCalls.clear();
        break;
      case "step/start": {
        this.steps += 1;
        const key = stepKeyOf(payload);
        if (key) {
          this.currentStepKey = key;
          this.openSteps.set(key, ts);
        }
        break;
      }
      case "step/end":
        this.stepsCompleted += 1;
        break;
      case "assistant/message": {
        const usage = asUsage(payload["usage"]);
        if (usage) {
          this.inputTokens += usage.inputTokens;
          this.outputTokens += usage.outputTokens;
        }
        const key = stepKeyOf(payload, this.currentStepKey);
        if (key !== undefined) {
          const started = this.openSteps.get(key);
          if (started !== undefined) {
            this.llmMs += asFiniteDuration(started, ts);
            this.openSteps.delete(key);
          }
        }
        break;
      }
      case "tool/call": {
        this.toolCalls += 1;
        const callId = callIdOf(payload);
        if (callId) this.pendingCalls.set(callId, ts);
        break;
      }
      case "tool/result": {
        this.toolResults += 1;
        const callId = callIdOf(payload);
        if (callId) {
          const dispatched = this.pendingCalls.get(callId);
          if (dispatched !== undefined) {
            this.toolMs += asFiniteDuration(dispatched, ts);
            this.pendingCalls.delete(callId);
          }
        }
        break;
      }
      default:
        break;
    }

    const message = deriveMessageFromEvent(event);
    if (message) {
      this.messages += 1;
      switch (message.role) {
        case "user":
          this.userMessages += 1;
          break;
        case "assistant":
          this.assistantMessages += 1;
          break;
        case "tool":
          this.toolMessages += 1;
          break;
        default:
          break;
      }
    }

    this.consumedSeq = Math.max(this.consumedSeq, event.seq + 1);
  }

  snapshot(): SessionStatsProjection {
    return {
      sessionId: this.sessionId,
      turns: this.turns,
      turnsCompleted: this.turnsCompleted,
      steps: this.steps,
      stepsCompleted: this.stepsCompleted,
      messages: this.messages,
      userMessages: this.userMessages,
      assistantMessages: this.assistantMessages,
      toolMessages: this.toolMessages,
      toolCalls: this.toolCalls,
      toolResults: this.toolResults,
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
      totalUsageTokens: this.inputTokens + this.outputTokens,
      llmMs: this.llmMs,
      toolMs: this.toolMs,
      durationMs:
        this.firstEventTs === undefined || this.lastEventTs === undefined
          ? 0
          : Math.max(0, this.lastEventTs - this.firstEventTs),
      firstSeq: this.firstSeq,
      lastSeq: this.lastSeq,
      logRevision: this.consumedSeq,
    };
  }
}

/**
 * @description Project a session log into conversation statistics
 * @param {SessionEvent[]} events - the durable log.
 * @param {ProjectSessionOptions} options - session identity and optional model.
 * @return {SessionStatsProjection} the folded statistics.
 * @function projectSessionStats
 * @category Session
 */
export function projectSessionStats(
  events: readonly SessionEvent[],
  options: ProjectSessionOptions
): SessionStatsProjection {
  const fold = new SessionStatsFold(options.sessionId);
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  for (const event of ordered) fold.apply(event);
  return fold.snapshot();
}

/**
 * @description Rebuild every session projection from the durable log
 * @summary Recomputes token measurement, context pressure, and conversation
 * statistics in one deterministic replay. Intended for recovery, cache
 * invalidation, and callers that need all derived figures from one consistent
 * revision of the log.
 * @param {SessionEvent[]} events - the durable log.
 * @param {ProjectSessionOptions} options - session identity and optional model.
 * @return {Object} the rebuilt projections.
 * @function rebuildSessionProjections
 * @category Session
 */
export function rebuildSessionProjections(
  events: readonly SessionEvent[],
  options: ProjectSessionOptions
): {
  measurement: TokenMeasurement;
  pressure: SessionPressureProjection;
  stats: SessionStatsProjection;
} {
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  const measurementFold = new SessionProjectionFold(
    options.sessionId,
    options.model
  );
  const statsFold = new SessionStatsFold(options.sessionId);
  for (const event of ordered) {
    measurementFold.apply(event);
    statsFold.apply(event);
  }
  const snapshot = measurementFold.snapshot();
  return {
    measurement: snapshot.measurement,
    pressure: snapshot.pressure,
    stats: statsFold.snapshot(),
  };
}

/**
 * @description One row of a projected turn panel
 * @summary Kind selects how the chat renders the row: `input` is the user
 * message, `system` the legacy system prompt fallback, `context` an injected
 * context section or reminder, `skills` a skill catalog update, `reasoning`
 * model reasoning, `tool` a tool call with its result, `usage` the turn's
 * token and model summary, and `request` the recorded `request/header`
 * snapshot (header plus bounded request).
 * @typedef TurnPanelEntry
 * @category Session
 */
export type TurnPanelEntry = {
  kind:
    | "input"
    | "system"
    | "context"
    | "skills"
    | "reasoning"
    | "tool"
    | "usage"
    | "request";
  /** Log sequence number of the event that produced the entry. */
  seq: number;
  /** Display title (producer name for context rows, tool name for tool rows). */
  title: string;
  /** Exact injected text, message content or reasoning text when applicable. */
  text?: string;
  /** Structured row data (tool call details, usage buckets, section metadata). */
  data?: unknown;
};

/**
 * @description Lifecycle status of a projected turn
 * @typedef SessionTurnStatus
 * @category Session
 */
export type SessionTurnStatus = "live" | "completed" | "stopped" | "failed";

/**
 * @description Error recorded on a failed turn
 * @interface SessionTurnError
 * @category Session
 */
export interface SessionTurnError {
  /** Error class name when recorded. */
  name?: string;
  /** Error message; absent when the turn failed without one. */
  message: string;
}

/**
 * @description One turn folded from the durable session log
 * @summary Produced by {@link projectSessionTurns}; the same shape feeds the
 * live turn frames and a reopened session so durations and rows match.
 * @interface SessionTurnProjection
 * @category Session
 */
export interface SessionTurnProjection {
  /** Turn identifier from `turn/start`. */
  turnId: string;
  /** User message id carried by `turn/start`, when present. */
  inputId?: string;
  /** Turn start timestamp in epoch milliseconds. */
  startedAt: number;
  /** Turn end timestamp in epoch milliseconds; absent while live. */
  endedAt?: number;
  /** Turn duration in milliseconds (`max(1000, endedAt - startedAt)`). */
  durationMs?: number;
  /** Projected turn status. */
  status: SessionTurnStatus;
  /** Provider error recorded on a failed turn, when present. */
  error?: SessionTurnError;
  /** Model id when recorded by the turn or an assistant message. */
  model?: string;
  /** Provider id when recorded by the turn or an assistant message. */
  provider?: string;
  /** Token usage accumulated for the turn. */
  usage: TokenUsageBuckets;
  /** Step count reported by `turn/end` or counted from `step/start`. */
  steps: number;
  /** Panel entries in log order. */
  entries: TurnPanelEntry[];
}

interface MutableTurn {
  turnId: string;
  inputId?: string;
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  status: SessionTurnStatus;
  error?: SessionTurnError;
  model?: string;
  provider?: string;
  usage: TokenUsageBuckets;
  steps: number;
  entries: TurnPanelEntry[];
  closed: boolean;
  toolEntries: Map<string, TurnPanelEntry>;
}

/**
 * @description Formats a turn duration for the timer header
 * @summary Floors to whole seconds with a one second minimum, then renders
 * `Ns`, `Nm Ns` or `Nh Nm` without leading zeros (`400` -> `1s`, `3400` ->
 * `3s`, `65000` -> `1m 5s`, `3720000` -> `1h 2m`).
 * @param {number} durationMs - Duration in milliseconds.
 * @return {string} the display duration.
 * @function formatTurnDuration
 * @category Session
 */
export function formatTurnDuration(durationMs: number): string {
  const ms = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  const totalSeconds = Math.max(1, Math.floor(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (totalMinutes < 60) {
    return seconds > 0 ? `${totalMinutes}m ${seconds}s` : `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

function emptyTurnUsage(): TokenUsageBuckets {
  return { inputTokens: 0, outputTokens: 0 };
}

function addUsageBuckets(
  base: TokenUsageBuckets,
  extra: TokenUsageBuckets
): TokenUsageBuckets {
  const next: TokenUsageBuckets = {
    inputTokens: base.inputTokens + extra.inputTokens,
    outputTokens: base.outputTokens + extra.outputTokens,
  };
  const totalTokens = toFiniteNumber(base.totalTokens) ?? 0;
  const extraTotal = toFiniteNumber(extra.totalTokens) ?? 0;
  if (base.totalTokens !== undefined || extra.totalTokens !== undefined) {
    next.totalTokens = totalTokens + extraTotal;
  }
  const cacheRead = base.cacheReadTokens ?? 0;
  const extraCacheRead = extra.cacheReadTokens ?? 0;
  if (base.cacheReadTokens !== undefined || extra.cacheReadTokens !== undefined) {
    next.cacheReadTokens = cacheRead + extraCacheRead;
  }
  const cacheWrite = base.cacheWriteTokens ?? 0;
  const extraCacheWrite = extra.cacheWriteTokens ?? 0;
  if (base.cacheWriteTokens !== undefined || extra.cacheWriteTokens !== undefined) {
    next.cacheWriteTokens = cacheWrite + extraCacheWrite;
  }
  const reasoning = base.reasoningTokens ?? 0;
  const extraReasoning = extra.reasoningTokens ?? 0;
  if (base.reasoningTokens !== undefined || extra.reasoningTokens !== undefined) {
    next.reasoningTokens = reasoning + extraReasoning;
  }
  return next;
}

function sectionProducer(name: string, text: string): string {
  if (name.startsWith("harness:context:instructions:")) {
    const match = /^Instructions from ([^\n]+)/.exec(text);
    if (match && match[1].trim().length > 0) return match[1].trim();
    const parts = name.split(":");
    return parts[parts.length - 1] || name;
  }
  if (name === "harness:context:time") return "time-context";
  if (name.startsWith("harness:")) return "runtime-context";
  if (name.includes(":") && !name.startsWith("plan:")) return "runtime-context";
  const parts = name.split(":");
  return parts[parts.length - 1] || name;
}

function textOfContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => block && block["type"] === "text")
    .map((block) => String(block["text"] ?? ""))
    .join("");
}

function turnEndError(payload: Record<string, any>): SessionTurnError | undefined {
  const error = payload["error"];
  if (typeof error === "string" && error.length > 0) return { message: error };
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const message = record["message"];
    if (typeof message === "string" && message.length > 0) {
      return {
        ...(typeof record["name"] === "string" && record["name"].length > 0
          ? { name: record["name"] }
          : {}),
        message,
      };
    }
  }
  return undefined;
}

/**
 * @description Project a session log into turn views
 * @summary One pure fold shared by the live chat and a reopened session. Each
 * `turn/start` opens a turn; `turn/end` maps `done` to `completed`, `cancelled`
 * to `stopped` and `failed`/`error` to `failed`. A later `turn/start` that
 * replaces an unclosed turn marks it `failed` with no error, until an event that
 * names the replaced turn shows that both overlap; `options.liveTurnId` is never
 * replaced. An unclosed tail stays `live`. Entries are appended in log order; a `request/header` appends
 * a `request` entry carrying the header and bounded request snapshot.
 * @param {readonly SessionEvent[]} events - durable log or normalized live events.
 * @param {ProjectSessionOptions} options - session identity, and the turn known to run.
 * @return {SessionTurnProjection[]} the projected turns in start order.
 * @function projectSessionTurns
 * @category Session
 */
export function projectSessionTurns(
  events: readonly SessionEvent[],
  options: ProjectSessionOptions
): SessionTurnProjection[] {
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  const turns: MutableTurn[] = [];
  const byId = new Map<string, MutableTurn>();
  let latest: MutableTurn | undefined;

  const closeReplaced = (endedAt: number): void => {
    const current = latest;
    if (!current || current.closed || current.turnId === options.liveTurnId) return;
    current.status = "failed";
    current.endedAt = endedAt;
    current.durationMs = Math.max(1000, endedAt - current.startedAt);
    current.closed = true;
  };

  for (const event of ordered) {
    if (!event || typeof event.seq !== "number") continue;
    const payload = (event.payload ?? {}) as Record<string, any>;
    const ts = Number.isFinite(event.ts) ? event.ts : 0;

    if (event.type === "turn/start") {
      closeReplaced(ts);
      const selection = payload["model"];
      const model =
        typeof selection === "string"
          ? selection
          : selection && typeof selection === "object" && typeof selection["model"] === "string"
            ? selection["model"]
            : undefined;
      const provider =
        selection && typeof selection === "object" && typeof selection["provider"] === "string"
          ? selection["provider"]
          : undefined;
      const turn: MutableTurn = {
        turnId:
          typeof payload["turnId"] === "string" && payload["turnId"].length > 0
            ? payload["turnId"]
            : `turn-${event.seq}`,
        ...(typeof payload["inputId"] === "string" && payload["inputId"].length > 0
          ? { inputId: payload["inputId"] }
          : {}),
        startedAt: ts,
        status: "live",
        ...(model ? { model } : {}),
        ...(provider ? { provider } : {}),
        usage: emptyTurnUsage(),
        steps: 0,
        entries: [],
        closed: false,
        toolEntries: new Map<string, TurnPanelEntry>(),
      };
      turns.push(turn);
      byId.set(turn.turnId, turn);
      latest = turn;
      continue;
    }

    if (!latest) continue;
    const named = eventTurnId(event);
    const owner = named === undefined ? undefined : byId.get(named);
    // An event of a turn that is not in the log belongs to none.
    if (!owner && typeof payload["turnId"] === "string" && payload["turnId"].length > 0) continue;
    const current: MutableTurn = owner ?? latest;
    if (current !== latest && current.closed && current.status === "failed" && !current.error) {
      // Replaced, and still writing: the two turns overlap.
      current.closed = false;
      current.status = "live";
      current.endedAt = undefined;
      current.durationMs = undefined;
    }

    switch (event.type) {
      case "step/start":
        current.steps += 1;
        break;
      case "user/message": {
        const text = textOfContent(payload["content"] ?? payload["message"]?.["content"]);
        current.entries.push({
          kind: "input",
          seq: event.seq,
          title: "Input",
          ...(text.length > 0 ? { text } : {}),
        });
        break;
      }
      case "system/message": {
        const message = payload["message"] as Record<string, any> | undefined;
        const content = textOfContent(message?.["content"]);
        const sections = Array.isArray(payload["sections"])
          ? (payload["sections"] as Array<Record<string, any>>)
          : undefined;
        if (sections && sections.length > 0) {
          for (const raw of sections) {
            const name = typeof raw?.["name"] === "string" ? raw["name"] : "";
            const text = typeof raw?.["text"] === "string" ? raw["text"] : "";
            current.entries.push({
              kind: "context",
              seq: event.seq,
              title: sectionProducer(name, text),
              text,
              data: { name },
            });
          }
        } else {
          current.entries.push({
            kind: "system",
            seq: event.seq,
            title: "System prompt",
            text: content,
          });
        }
        break;
      }
      case "context/latest-reminder": {
        const text =
          typeof payload["message"] === "string" && payload["message"].length > 0
            ? payload["message"]
            : typeof payload["line"] === "string"
              ? payload["line"]
              : "";
        current.entries.push({
          kind: "context",
          seq: event.seq,
          title: "latest-reminder",
          text,
        });
        break;
      }
      case "skills/catalog-update": {
        const message = payload["message"] as Record<string, any> | undefined;
        current.entries.push({
          kind: "skills",
          seq: event.seq,
          title: "skill-catalog",
          text: textOfContent(message?.["content"] ?? payload["content"]),
        });
        break;
      }
      case "request/header": {
        const header = payload["header"];
        const request = payload["request"];
        current.entries.push({
          kind: "request",
          seq: event.seq,
          title: "Request",
          text: JSON.stringify({ header, request }, null, 2),
          data: { header, request },
        });
        break;
      }
      case "assistant/message": {
        const message = payload["message"] as Record<string, any> | undefined;
        const blocks = Array.isArray(message?.["content"])
          ? (message!["content"] as Array<Record<string, any>>)
          : [];
        for (const block of blocks) {
          if (
            block &&
            block["type"] === "reasoning" &&
            typeof block["text"] === "string" &&
            block["text"].length > 0
          ) {
            current.entries.push({
              kind: "reasoning",
              seq: event.seq,
              title: "Thinking",
              text: block["text"],
            });
          }
        }
        const usage = asUsage(payload["usage"]);
        if (usage) current.usage = addUsageBuckets(current.usage, usage);
        if (typeof payload["model"] === "string" && payload["model"].length > 0) {
          current.model = payload["model"];
        }
        if (typeof payload["provider"] === "string" && payload["provider"].length > 0) {
          current.provider = payload["provider"];
        }
        break;
      }
      case "tool/call": {
        const call = (payload["call"] ?? {}) as Record<string, any>;
        const callId =
          typeof call["id"] === "string" && call["id"].length > 0
            ? call["id"]
            : typeof payload["callId"] === "string"
              ? payload["callId"]
              : undefined;
        const name = typeof call["name"] === "string" ? call["name"] : "tool";
        const args = payload["arguments"] !== undefined ? payload["arguments"] : call["args"];
        const entry: TurnPanelEntry = {
          kind: "tool",
          seq: event.seq,
          title: name,
          data: {
            ...(callId ? { callId } : {}),
            name,
            ...(args !== undefined ? { arguments: args } : {}),
          },
        };
        current.entries.push(entry);
        if (callId) current.toolEntries.set(callId, entry);
        break;
      }
      case "tool/result": {
        const result = (payload["result"] ?? payload) as Record<string, any>;
        const call = (payload["call"] ?? {}) as Record<string, any>;
        const callId =
          typeof result["callId"] === "string" && result["callId"].length > 0
            ? result["callId"]
            : typeof call["id"] === "string" && call["id"].length > 0
              ? call["id"]
              : typeof payload["callId"] === "string"
                ? payload["callId"]
                : undefined;
        const content =
          typeof result["content"] === "string"
            ? result["content"]
            : typeof payload["content"] === "string"
              ? payload["content"]
              : "";
        const isError = result["isError"] === true || payload["isError"] === true;
        const errorMessage =
          typeof result["error"]?.message === "string"
            ? result["error"].message
            : isError && content.length > 0
              ? content
              : undefined;
        // A result names no turn: its call does, in the latest one or in one that overlaps it.
        const entry = callId
          ? (current.toolEntries.get(callId) ??
            turns.find((turn) => !turn.closed && turn.toolEntries.has(callId))?.toolEntries.get(callId))
          : undefined;
        if (entry) {
          const data = (entry.data ?? {}) as Record<string, unknown>;
          entry.data = {
            ...data,
            result: content,
            isError,
            ...(errorMessage ? { error: errorMessage } : {}),
          };
        } else {
          current.entries.push({
            kind: "tool",
            seq: event.seq,
            title: typeof result["name"] === "string" ? result["name"] : "tool",
            data: {
              ...(callId ? { callId } : {}),
              result: content,
              isError,
              ...(errorMessage ? { error: errorMessage } : {}),
            },
          });
        }
        break;
      }
      case "turn/end": {
        const status = payload["status"];
        current.status =
          status === "cancelled"
            ? "stopped"
            : status === "failed" || status === "error"
              ? "failed"
              : "completed";
        current.endedAt = ts;
        current.durationMs = Math.max(1000, ts - current.startedAt);
        if (typeof payload["steps"] === "number" && Number.isFinite(payload["steps"])) {
          current.steps = payload["steps"];
        }
        const endUsage = asUsage(payload["usage"]);
        if (endUsage) current.usage = { ...endUsage };
        if (current.status === "failed") {
          const error = turnEndError(payload);
          if (error) current.error = error;
        }
        current.entries.push({
          kind: "usage",
          seq: event.seq,
          title: "Usage",
          data: {
            inputTokens: current.usage.inputTokens,
            outputTokens: current.usage.outputTokens,
            ...(current.usage.cacheReadTokens !== undefined
              ? { cacheReadTokens: current.usage.cacheReadTokens }
              : {}),
            ...(current.usage.cacheWriteTokens !== undefined
              ? { cacheWriteTokens: current.usage.cacheWriteTokens }
              : {}),
            ...(current.model ? { model: current.model } : {}),
            ...(current.provider ? { provider: current.provider } : {}),
          },
        });
        current.closed = true;
        break;
      }
      default:
        break;
    }
  }

  return turns.map((turn) => ({
    turnId: turn.turnId,
    ...(turn.inputId ? { inputId: turn.inputId } : {}),
    startedAt: turn.startedAt,
    ...(turn.endedAt !== undefined ? { endedAt: turn.endedAt } : {}),
    ...(turn.durationMs !== undefined ? { durationMs: turn.durationMs } : {}),
    status: turn.status,
    ...(turn.error ? { error: turn.error } : {}),
    ...(turn.model ? { model: turn.model } : {}),
    ...(turn.provider ? { provider: turn.provider } : {}),
    usage: { ...turn.usage },
    steps: turn.steps,
    entries: turn.entries.map((entry) => ({ ...entry })),
  }));
}

/**
 * @description Settlement status of one projected command row
 * @typedef SessionCommandStatus
 * @category Session
 */
export type SessionCommandStatus = "running" | "success" | "error";

/**
 * @description One slash-command row folded from `command/run` and `command/done`
 * @summary `seq` and `ts` are the pairing `command/run` event's coordinates.
 * `linkedEvent` is the earlier domain event named by a successful result's
 * `sourceEventSeq`, when that event exists in the input log.
 * @interface SessionCommandProjection
 * @category Session
 */
export interface SessionCommandProjection {
  /** Pairing id shared by `command/run` and `command/done`. */
  commandId: string;
  /** Lowercase command token recorded by `command/run`. */
  name: string;
  /** Stable first-party identity, when recorded. */
  definitionId?: string;
  /** Exact input after the command name, when recorded. */
  rawInput?: string;
  /** Whether the command is still running or settled. */
  status: SessionCommandStatus;
  /** Settlement text, when the handler supplied one. */
  text?: string;
  /** Earlier authoritative domain event named by `sourceEventSeq`. */
  linkedEvent?: SessionEvent;
  /** Sequence of the pairing `command/run` event. */
  seq: number;
  /** Timestamp of the pairing `command/run` event. */
  ts: number;
}

interface MutableSessionCommand {
  commandId: string;
  name: string;
  definitionId?: string;
  rawInput?: string;
  status: SessionCommandStatus;
  text?: string;
  linkedEvent?: SessionEvent;
  seq: number;
  ts: number;
}

/**
 * @description Fold `command/run` and `command/done` events into command rows
 * @summary One row per `commandId`, in `command/run` order. A `command/done`
 * settles its row's status and text; a successful result naming a
 * `sourceEventSeq` that exists in the log attaches that event as
 * `linkedEvent`. Events without a pairing `command/run` contribute no row.
 * @param {readonly SessionEvent[]} events - durable log or normalized live events.
 * @return {SessionCommandProjection[]} the projected command rows.
 * @function projectSessionCommands
 * @category Session
 */
export function projectSessionCommands(
  events: readonly SessionEvent[]
): SessionCommandProjection[] {
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  const bySeq = new Map<number, SessionEvent>();
  for (const event of ordered) bySeq.set(event.seq, event);
  const rows: MutableSessionCommand[] = [];
  const byId = new Map<string, MutableSessionCommand>();
  for (const event of ordered) {
    const payload = (event.payload ?? {}) as Record<string, any>;
    if (event.type === "command/run") {
      const commandId =
        typeof payload["commandId"] === "string" ? payload["commandId"] : "";
      if (!commandId) continue;
      const row: MutableSessionCommand = {
        commandId,
        name: typeof payload["name"] === "string" ? payload["name"] : "",
        status: "running",
        seq: event.seq,
        ts: Number.isFinite(event.ts) ? event.ts : 0,
      };
      if (typeof payload["definitionId"] === "string" && payload["definitionId"].length > 0) {
        row.definitionId = payload["definitionId"];
      }
      if (typeof payload["rawInput"] === "string") {
        row.rawInput = payload["rawInput"];
      }
      rows.push(row);
      byId.set(commandId, row);
      continue;
    }
    if (event.type === "command/done") {
      const commandId =
        typeof payload["commandId"] === "string" ? payload["commandId"] : "";
      const row = commandId ? byId.get(commandId) : undefined;
      if (!row) continue;
      const result = payload["result"] as
        | { kind?: unknown; text?: unknown; sourceEventSeq?: unknown }
        | undefined;
      row.status = result?.kind === "error" ? "error" : "success";
      if (typeof result?.text === "string") row.text = result.text;
      if (
        result?.kind === "success" &&
        typeof result.sourceEventSeq === "number" &&
        Number.isSafeInteger(result.sourceEventSeq)
      ) {
        const linked = bySeq.get(result.sourceEventSeq);
        if (linked) row.linkedEvent = linked;
      }
    }
  }
  return rows.map((row) => ({
    commandId: row.commandId,
    name: row.name,
    ...(row.definitionId !== undefined ? { definitionId: row.definitionId } : {}),
    ...(row.rawInput !== undefined ? { rawInput: row.rawInput } : {}),
    status: row.status,
    ...(row.text !== undefined ? { text: row.text } : {}),
    ...(row.linkedEvent !== undefined ? { linkedEvent: row.linkedEvent } : {}),
    seq: row.seq,
    ts: row.ts,
  }));
}
