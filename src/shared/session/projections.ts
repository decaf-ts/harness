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
