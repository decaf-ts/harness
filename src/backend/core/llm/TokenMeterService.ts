import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { asHarnessError, HarnessError } from "../../../shared/errors";
import { EventBus, SESSION_EVENT_CHANNEL } from "../events/EventBus";
import type { SessionEvent } from "../../../shared/session/models";
import { SessionLogService } from "../session/SessionLogService";
import type {
  SessionPressureProjection,
  TokenMeasurement,
  TokenMeterRequestHeader,
} from "../../../shared/session/projections/interfaces";
import {
  SessionProjectionFold,
  estimateMessage as estimateMessageTokens,
  resolveContextWindow,
} from "../../../shared/session/projections/tokens";
import type { LlmMessage } from "../../../shared/session/models";

export interface TokenMeterDependencies {
  bus?: EventBus;
  sessions?: SessionLogService;
}

@service("harness-token-meter")
export class TokenMeterService extends Service {
  @service("harness-event-bus")
  protected injectedBus!: EventBus;

  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  private busRef?: EventBus;
  private sessionsRef?: SessionLogService;
  private readonly folds = new Map<string, SessionProjectionFold>();
  private disposer?: () => void;

  constructor() {
    super();
  }

  private get bus(): EventBus {
    return this.busRef ?? this.injectedBus;
  }

  private get sessionLog(): SessionLogService {
    return this.sessionsRef ?? this.injectedSessions;
  }

  initialize(
    deps: TokenMeterDependencies = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.dispose();
    this.folds.clear();
    if (deps.bus) this.busRef = deps.bus;
    if (deps.sessions) this.sessionsRef = deps.sessions;
    this.disposer = this.bus.register(
      SESSION_EVENT_CHANNEL,
      "emit",
      (event: SessionEvent) => this.ingest(event),
      ...args
    );
    log.info("Token meter subscribed to session/event");
    return () => this.dispose();
  }

  private ingest(event: SessionEvent): void {
    if (!event || typeof event.sessionId !== "string") return;
    if (!event.sessionId) return;
    this.foldFor(event.sessionId).apply(event);
  }

  private foldFor(sessionId: string): SessionProjectionFold {
    let fold = this.folds.get(sessionId);
    if (!fold) {
      fold = new SessionProjectionFold(sessionId);
      this.folds.set(sessionId, fold);
    }
    return fold;
  }

  private async sync(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionProjectionFold> {
    if (!sessionId || typeof sessionId !== "string") {
      throw new HarnessError(
        "A session id is required to measure token pressure"
      );
    }
    const fold = this.foldFor(sessionId);
    let events: SessionEvent[];
    try {
      events = await this.sessionLog.history(sessionId, ...args);
    } catch (error) {
      throw asHarnessError(
        error,
        `Failed to read the session log for "${sessionId}"`,
        "TokenMeterReadError"
      );
    }
    for (const event of events) {
      if (event.seq >= fold.logRevision) fold.apply(event);
    }
    if (!fold.model) {
      const session = await this.sessionLog.getSession(sessionId, ...args);
      fold.setModel(session.model);
    }
    return fold;
  }

  async measure(
    sessionId: string,
    header?: TokenMeterRequestHeader,
    ...args: MaybeContextualArg<any>
  ): Promise<TokenMeasurement> {
    const { log } = (await this.logCtx(args, "measure", true)).for(
      this.measure
    );
    const fold = await this.sync(sessionId, ...args);
    const measurement = fold.measure(header);
    log.debug(
      `Measured ${measurement.totalTokens} token(s) for session "${sessionId}"`,
      { baseline: measurement.baseline.kind }
    );
    return measurement;
  }

  async pressure(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionPressureProjection> {
    const { log } = (await this.logCtx(args, "pressure", true)).for(
      this.pressure
    );
    const fold = await this.sync(sessionId, ...args);
    const projection = fold.pressure();
    log.debug(
      `Projected ${projection.projectedTokens} token(s) for session "${sessionId}"`,
      { occupancy: projection.occupancy }
    );
    return projection;
  }

  cachedPressure(sessionId: string): SessionPressureProjection | undefined {
    return this.folds.get(sessionId)?.pressure();
  }

  estimateMessage(message: LlmMessage): number {
    return estimateMessageTokens(message);
  }

  contextWindow(model?: string): number {
    return resolveContextWindow(model);
  }

  dispose(): void {
    if (this.disposer) {
      this.disposer();
      this.disposer = undefined;
    }
  }
}
