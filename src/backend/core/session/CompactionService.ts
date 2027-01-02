import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { asHarnessError, HarnessError } from "../../../shared/errors";
import { TokenMeterService } from "../llm/TokenMeterService";
import {
  COMPACTION_EVENT_TYPE,
  asCompactionEventPayload,
  isCompactionEvent,
  isContextOverflowError,
  type CompactionBuildContext,
  type CompactionEventPayload,
  type CompactionReason,
  type CompactionRecord,
} from "./compaction";
import { SessionLogService } from "./SessionLogService";
import {
  deriveMessageFromEvent,
  type LlmMessage,
  type LlmRole,
  type SessionEvent,
} from "../../../shared/session/models";
import { estimateMessage, resolveContextWindow } from "../../../shared/session/projections/tokens";

export interface CompactionConfig {
  enabled?: boolean;
  thresholdTokens?: number;
  thresholdOccupancy?: number;
  keepRecentMessages?: number;
  summaryMaxChars?: number;
  summaryRole?: LlmRole;
  model?: string;
}

export interface ResolvedCompactionConfig {
  enabled: boolean;
  thresholdTokens?: number;
  thresholdOccupancy: number;
  keepRecentMessages: number;
  summaryMaxChars: number;
  summaryRole: LlmRole;
  model?: string;
}

export const DEFAULT_COMPACTION_CONFIG: ResolvedCompactionConfig = {
  enabled: true,
  thresholdOccupancy: 0.85,
  keepRecentMessages: 6,
  summaryMaxChars: 2_000,
  summaryRole: "system",
};

export interface CompactionDependencies {
  sessions?: SessionLogService;
  meter?: TokenMeterService;
}

export interface CompactionDecision {
  sessionId: string;
  shouldCompact: boolean;
  action: "compact" | "keep";
  projectedTokens: number;
  thresholdTokens: number;
  occupancy: number;
  contextWindow: number;
  messageCount: number;
  compactableMessageCount: number;
  model?: string;
}

export interface CompactionProjectionEntry {
  message: LlmMessage;
  seq: number;
  summary: boolean;
}

export interface CompactionProjection {
  sessionId: string;
  messages: LlmMessage[];
  entries: CompactionProjectionEntry[];
  records: CompactionRecord[];
  logRevision: number;
  projectedTokens: number;
  model?: string;
}

export interface CompactionOptions {
  reason?: CompactionReason;
  force?: boolean;
}

export interface CompactionResult extends CompactionDecision {
  compacted: boolean;
  reason: CompactionReason | "none";
  strategy: string;
  tokensBefore: number;
  tokensAfter: number;
  summary?: string;
  summaryMessage?: LlmMessage;
  event?: SessionEvent;
  coveredFromSeq?: number;
  coveredToSeq?: number;
  coveredMessageCount?: number;
  retainedMessageCount?: number;
}

export interface OverflowRetryContext {
  attempt: number;
  messages: LlmMessage[];
}

export interface OverflowRetryResult<T> {
  value: T;
  attempts: number;
  compacted: boolean;
  compaction?: CompactionResult;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isFraction(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1
  );
}

function resolveConfig(config: CompactionConfig): ResolvedCompactionConfig {
  const resolved: ResolvedCompactionConfig = {
    ...DEFAULT_COMPACTION_CONFIG,
    ...(config.enabled !== undefined ? { enabled: config.enabled } : {}),
  };
  if (config.thresholdTokens !== undefined) {
    if (!isPositiveInteger(config.thresholdTokens)) {
      throw new HarnessError(
        "Compaction thresholdTokens must be a positive integer"
      );
    }
    resolved.thresholdTokens = config.thresholdTokens;
  }
  if (config.thresholdOccupancy !== undefined) {
    if (!isFraction(config.thresholdOccupancy)) {
      throw new HarnessError(
        "Compaction thresholdOccupancy must be a fraction in (0, 1]"
      );
    }
    resolved.thresholdOccupancy = config.thresholdOccupancy;
  }
  if (config.keepRecentMessages !== undefined) {
    if (
      typeof config.keepRecentMessages !== "number" ||
      !Number.isInteger(config.keepRecentMessages) ||
      config.keepRecentMessages < 0
    ) {
      throw new HarnessError(
        "Compaction keepRecentMessages must be a non-negative integer"
      );
    }
    resolved.keepRecentMessages = config.keepRecentMessages;
  }
  if (config.summaryMaxChars !== undefined) {
    if (!isPositiveInteger(config.summaryMaxChars)) {
      throw new HarnessError(
        "Compaction summaryMaxChars must be a positive integer"
      );
    }
    resolved.summaryMaxChars = config.summaryMaxChars;
  }
  if (config.summaryRole !== undefined) {
    resolved.summaryRole = config.summaryRole;
  }
  if (typeof config.model === "string" && config.model.length > 0) {
    resolved.model = config.model;
  }
  return resolved;
}

function messageTokens(messages: readonly LlmMessage[]): number {
  return messages.reduce((total, message) => total + estimateMessage(message), 0);
}

function modelFromEvents(events: readonly SessionEvent[]): string | undefined {
  let model: string | undefined;
  for (const event of events) {
    const payload = (event.payload ?? {}) as Record<string, any>;
    if (typeof payload.model === "string" && payload.model.length > 0) {
      model = payload.model;
    }
  }
  return model;
}

export abstract class CompactionService extends Service {
  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  @service("harness-token-meter")
  protected injectedMeter!: TokenMeterService;

  private sessionsRef?: SessionLogService;
  private meterRef?: TokenMeterService;
  private configValue: ResolvedCompactionConfig = { ...DEFAULT_COMPACTION_CONFIG };

  constructor() {
    super();
  }

  protected abstract readonly strategy: string;

  protected abstract buildSummary(
    entries: readonly CompactionProjectionEntry[],
    context: CompactionBuildContext
  ): { summary: string; summaryMessage: LlmMessage };

  protected get config(): ResolvedCompactionConfig {
    return this.configValue;
  }

  protected get sessionLog(): SessionLogService {
    return this.sessionsRef ?? this.injectedSessions;
  }

  protected get meter(): TokenMeterService {
    return this.meterRef ?? this.injectedMeter;
  }

  initialize(
    deps: CompactionDependencies = {},
    config: CompactionConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (deps.meter) this.meterRef = deps.meter;
    this.configValue = resolveConfig(config);
    log.info("Initialized harness compaction service", {
      strategy: this.strategy,
      enabled: this.configValue.enabled,
      keepRecentMessages: this.configValue.keepRecentMessages,
    });
    return () => this.dispose();
  }

  async evaluate(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CompactionDecision> {
    const { log } = (await this.logCtx(args, "evaluate", true)).for(
      this.evaluate
    );
    const projection = await this.project(sessionId, ...args);
    const decision = await this.decisionFor(projection, ...args);
    log.debug(`Compaction decision for session "${sessionId}"`, {
      shouldCompact: decision.shouldCompact,
      projectedTokens: decision.projectedTokens,
      thresholdTokens: decision.thresholdTokens,
    });
    return decision;
  }

  async compactIfNeeded(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CompactionResult> {
    const decision = await this.evaluate(sessionId, ...args);
    if (!decision.shouldCompact) {
      return this.keptResult(decision);
    }
    return this.compact(sessionId, { reason: "threshold" }, ...args);
  }

  async compact(
    sessionId: string,
    options: CompactionOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<CompactionResult> {
    const { log } = (await this.logCtx(args, "compact", true)).for(
      this.compact
    );
    const reason = options.reason ?? "manual";
    const projection = await this.project(sessionId, ...args);
    const decision = await this.decisionFor(projection, ...args);
    const keep = this.config.keepRecentMessages;
    const entries = projection.entries;
    const compactable = Math.max(0, entries.length - keep);
    const folded = entries.slice(0, compactable);
    const retained = entries.slice(compactable);
    if (folded.length === 0) {
      log.debug(`No compactable prefix for session "${sessionId}"`);
      return this.keptResult(decision);
    }
    const coveredFromSeq = folded[0].seq;
    const coveredToSeq = folded[folded.length - 1].seq;
    const model = projection.model ?? this.config.model;
    const { summary, summaryMessage } = this.buildSummary(folded, {
      sessionId,
      coveredFromSeq,
      coveredToSeq,
      ...(model ? { model } : {}),
      summaryRole: this.config.summaryRole,
      summaryMaxChars: this.config.summaryMaxChars,
    });
    const tokensBefore = projection.projectedTokens;
    const tokensAfter = messageTokens([
      ...retained.map((entry) => entry.message),
      summaryMessage,
    ]);
    if (!options.force && tokensAfter >= tokensBefore) {
      log.debug(
        `Compaction of session "${sessionId}" would not reduce tokens; skipping`
      );
      return this.keptResult(decision);
    }
    const compactionId = `${sessionId}:compaction:${coveredToSeq}`;
    const payload: CompactionEventPayload = {
      compactionId,
      sessionId,
      reason,
      strategy: this.strategy,
      summary,
      summaryMessage,
      coveredFromSeq,
      coveredToSeq,
      coveredMessageCount: folded.length,
      retainedMessageCount: retained.length,
      tokensBefore,
      tokensAfter,
      thresholdTokens: decision.thresholdTokens,
      contextWindow: decision.contextWindow,
      ...(model ? { model } : {}),
      createdAt: Date.now(),
    };
    let event: SessionEvent;
    try {
      event = await this.sessionLog.append(
        sessionId,
        COMPACTION_EVENT_TYPE,
        payload as unknown as Record<string, any>,
        ...args
      );
    } catch (error) {
      throw asHarnessError(
        error,
        `Failed to persist the compaction summary for session "${sessionId}"`,
        "CompactionPersistError"
      );
    }
    log.info(`Compacted session "${sessionId}"`, {
      reason,
      coveredMessageCount: folded.length,
      retainedMessageCount: retained.length,
      tokensBefore,
      tokensAfter,
    });
    return {
      ...decision,
      shouldCompact: false,
      action: "keep",
      compacted: true,
      reason,
      strategy: this.strategy,
      tokensBefore,
      tokensAfter,
      summary,
      summaryMessage,
      event,
      coveredFromSeq,
      coveredToSeq,
      coveredMessageCount: folded.length,
      retainedMessageCount: retained.length,
    };
  }

  async project(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CompactionProjection> {
    const { log } = (await this.logCtx(args, "project", true)).for(
      this.project
    );
    const sessions = this.sessionsRef ?? this.injectedSessions;
    if (!sessions) {
      throw new HarnessError(
        "Compaction service requires a session log",
        "CompactionConfigurationError"
      );
    }
    let events: SessionEvent[];
    try {
      events = await sessions.history(sessionId, ...args);
    } catch (error) {
      throw asHarnessError(
        error,
        `Failed to read the session log for "${sessionId}"`,
        "CompactionReadError"
      );
    }
    const projection = this.projectEvents(sessionId, events);
    log.debug(`Projected ${projection.messages.length} message(s)`, {
      sessionId,
      compactions: projection.records.length,
    });
    return projection;
  }

  projectEvents(
    sessionId: string,
    events: readonly SessionEvent[]
  ): CompactionProjection {
    if (!sessionId) {
      throw new HarnessError(
        "A session id is required to project a compacted transcript"
      );
    }
    const ordered = [...events].sort((left, right) => left.seq - right.seq);
    const records: CompactionRecord[] = [];
    let latest: { payload: CompactionEventPayload; event: SessionEvent } | undefined;
    for (const event of ordered) {
      if (!isCompactionEvent(event)) continue;
      const payload = asCompactionEventPayload(event.payload);
      if (!payload) continue;
      records.push({
        ...payload,
        eventId: event.id,
        eventSeq: event.seq,
      });
      latest = { payload, event };
    }
    const coveredThrough = latest ? latest.payload.coveredToSeq : -1;
    const entries: CompactionProjectionEntry[] = [];
    if (latest) {
      entries.push({
        message: latest.payload.summaryMessage,
        seq: latest.event.seq,
        summary: true,
      });
    }
    for (const event of ordered) {
      if (isCompactionEvent(event)) continue;
      if (event.seq <= coveredThrough) continue;
      const message = deriveMessageFromEvent(event);
      if (message) {
        entries.push({ message, seq: event.seq, summary: false });
      }
    }
    const messages = entries.map((entry) => entry.message);
    const model = latest?.payload.model ?? modelFromEvents(ordered) ?? this.config.model;
    return {
      sessionId,
      messages,
      entries,
      records,
      logRevision: ordered.length,
      projectedTokens: messageTokens(messages),
      ...(model ? { model } : {}),
    };
  }

  async projectMessages(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmMessage[]> {
    const projection = await this.project(sessionId, ...args);
    return projection.messages;
  }

  async runWithOverflowRetry<T>(
    sessionId: string,
    run: (context: OverflowRetryContext) => Promise<T>,
    ...args: MaybeContextualArg<any>
  ): Promise<OverflowRetryResult<T>> {
    const { log } = (await this.logCtx(args, "runWithOverflowRetry", true)).for(
      this.runWithOverflowRetry
    );
    const initial = await this.projectMessages(sessionId, ...args);
    try {
      const value = await run({ attempt: 0, messages: initial });
      return { value, attempts: 1, compacted: false };
    } catch (error) {
      if (!isContextOverflowError(error)) throw error;
      log.warn(
        `Provider overflow on session "${sessionId}"; compacting and retrying once`
      );
      const compaction = await this.compact(
        sessionId,
        { reason: "overflow", force: true },
        ...args
      );
      const retryMessages = await this.projectMessages(sessionId, ...args);
      try {
        const value = await run({ attempt: 1, messages: retryMessages });
        return {
          value,
          attempts: 2,
          compacted: compaction.compacted,
          compaction,
        };
      } catch (retryError) {
        if (isContextOverflowError(retryError)) {
          throw new HarnessError(
            `Provider overflow persisted after one compaction retry for session "${sessionId}"`,
            "CompactionOverflowError",
            413
          );
        }
        throw retryError;
      }
    }
  }

  dispose(): void {
    this.sessionsRef = undefined;
    this.meterRef = undefined;
  }

  private async decisionFor(
    projection: CompactionProjection,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CompactionDecision> {
    const model = projection.model ?? this.config.model;
    const meter = this.meterRef ?? this.injectedMeter;
    // The session's own reading: it follows the provider, not only the model id.
    const pressure = await meter?.pressure(projection.sessionId, ...args);
    const contextWindow =
      pressure?.contextWindow ?? resolveContextWindow(model);
    const fallbackThreshold =
      this.config.thresholdTokens ??
      Math.max(1, Math.floor(this.config.thresholdOccupancy * contextWindow));
    let autoCompact: unknown;
    try {
      const session = await this.sessionLog.getSession(projection.sessionId, ...args);
      autoCompact = session?.settings?.["autoCompact"];
    } catch {
      autoCompact = undefined;
    }
    const thresholdTokens =
      autoCompact === "200k" && contextWindow > 0
        ? Math.min(200_000, contextWindow)
        : autoCompact === "1m" && contextWindow > 0
          ? Math.min(1_000_000, contextWindow)
          : fallbackThreshold;
    const compactableMessageCount = Math.max(
      0,
      projection.entries.length - this.config.keepRecentMessages
    );
    const shouldCompact =
      this.config.enabled &&
      compactableMessageCount > 0 &&
      projection.projectedTokens > thresholdTokens;
    return {
      sessionId: projection.sessionId,
      shouldCompact,
      action: shouldCompact ? "compact" : "keep",
      projectedTokens: projection.projectedTokens,
      thresholdTokens,
      occupancy: contextWindow > 0 ? projection.projectedTokens / contextWindow : 0,
      contextWindow,
      messageCount: projection.entries.length,
      compactableMessageCount,
      ...(model ? { model } : {}),
    };
  }

  private keptResult(
    decision: CompactionDecision
  ): CompactionResult {
    return {
      ...decision,
      compacted: false,
      reason: "none",
      strategy: this.strategy,
      tokensBefore: decision.projectedTokens,
      tokensAfter: decision.projectedTokens,
    };
  }
}
