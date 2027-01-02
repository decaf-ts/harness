import type { LlmRole, SessionEvent } from "../models";
import type {
  SessionCommandStatus,
  SessionTurnStatus,
  TokenMeasurementBaseline,
  TurnPanelEntry,
} from "./types";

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
