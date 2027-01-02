import { HarnessError } from "../../errors";
import type { SessionEvent } from "../models";
import { deriveMessageFromEvent } from "../models";
import { asUsage } from "./helpers";
import type {
  ProjectSessionOptions,
  SessionPressureProjection,
  SessionStatsProjection,
  TokenMeasurement,
} from "./interfaces";
import { SessionProjectionFold } from "./tokens";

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
