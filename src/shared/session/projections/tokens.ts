import { HarnessError } from "../../errors";
import { LLM_MODEL_CATALOG } from "../../llm/models";
import type { LlmMessage, SessionEvent } from "../models";
import { deriveMessageFromEvent } from "../models";
import {
  BLOCK_OVERHEAD,
  CHARS_PER_TOKEN,
  DEFAULT_CONTEXT_WINDOW,
  ROLE_OVERHEAD,
} from "./constants";
import { asUsage, toPositiveInteger } from "./helpers";
import type {
  ProjectSessionOptions,
  SessionPressureProjection,
  TokenMeasurement,
  TokenMeterRequestHeader,
  TokenSurfaceNode,
  TokenUsageBuckets,
  TokenUsageProjection,
} from "./interfaces";
import type { TokenMeasurementBaseline } from "./types";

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
