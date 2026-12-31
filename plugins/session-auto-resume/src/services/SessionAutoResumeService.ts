import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Context,
  ModelService,
  Service,
  service,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { Logging } from "@decaf-ts/logging";
import {
  SESSION_AUTO_RESUME_BUS_KEY,
  SESSION_AUTO_RESUME_CONTINUATION_TEXT,
  SESSION_AUTO_RESUME_EVENT_CHANNEL,
  SESSION_AUTO_RESUME_SERVICE_KEY,
  type SessionAutoResumeDecision,
  type SessionAutoResumeEarlierRun,
  type SessionAutoResumeItem,
  type SessionAutoResumePreviousRun,
  type SessionAutoResumeReportItem,
  type SessionAutoResumeView,
} from "../contracts";
import {
  normalizeSessionAutoResumeConfig,
  selectStartupPolicy,
  type SessionAutoResumeConfig,
} from "../config";
import { SessionAutoResumeValidationError } from "../errors";
import {
  AutoResumeMarker,
  AutoResumeRun,
  AutoResumeState,
  SESSION_AUTO_RESUME_STATE_ID,
} from "../models/auto-resume.models";

const log = Logging.for("HarnessSessionAutoResume");
const SESSION_EVENT_CHANNEL = "session/event";

/**
 * @description Minimal durable session row the service reads
 * @interface SessionRowLike
 * @category Plugins
 */
export interface SessionRowLike {
  sessionId: string;
  title?: string;
  model?: string;
  /** Team whose lead this conversation is, when it is an orchestration. */
  orchestration?: unknown;
  /** Task whose agent works in this conversation, when it is a task run. */
  taskId?: string;
  /** What makes the conversation a room, when it is one. */
  room?: unknown;
}

/**
 * @description Minimal session event the service inspects
 * @interface SessionEventLike
 * @category Plugins
 */
export interface SessionEventLike {
  type: string;
  sessionId?: string;
  seq?: number;
  payload?: Record<string, any>;
}

/**
 * @description Minimal session-log surface the service depends on
 * @interface SessionLogLike
 * @category Plugins
 */
export interface SessionLogLike {
  getSession(sessionId: string, ...args: any[]): Promise<SessionRowLike>;
  history(sessionId: string, ...args: any[]): Promise<SessionEventLike[]>;
  append(
    sessionId: string,
    type: string,
    payload: Record<string, any>,
    ...args: any[]
  ): Promise<SessionEventLike>;
  assertDeviceMayWrite?(sessionId: string, ...args: any[]): Promise<void>;
}

/**
 * @description Minimal agent-loop surface the service depends on
 * @interface AgentsLike
 * @category Plugins
 */
export interface AgentsLike {
  agentStatus(sessionId: string, ...args: any[]): string | undefined;
  runTurn(
    sessionId: string,
    input: any,
    options?: any,
    ...args: any[]
  ): Promise<any>;
}

/**
 * @description Minimal turn-tracking surface the core hook exposes
 * @interface TurnTrackingLike
 * @category Plugins
 */
export interface TurnTrackingLike {
  attach(bus: EventBusLike, ...args: any[]): () => void;
  tail(
    sessionId: string,
    ...args: any[]
  ): Promise<{ sessionId: string; interrupted: boolean; state: string }>;
  isTurnInProgress(sessionId: string): boolean;
}

/**
 * @description Minimal LLM selector surface used only for a model fallback
 * @interface LlmLike
 * @category Plugins
 */
export interface LlmLike {
  modelName?: string;
}

/**
 * @description Minimal event-bus surface the service depends on
 * @interface EventBusLike
 * @category Plugins
 */
export interface EventBusLike {
  register(
    event: string,
    mode: string,
    handler: (payload: any, next?: any) => any,
    ...args: any[]
  ): () => void;
  dispatch(event: string, payload: any, ...args: any[]): Promise<any>;
  observable(event: string, ...args: any[]): any;
}

/**
 * @description Dependencies the plugin bundle hands the service on attach
 * @interface SessionAutoResumeDeps
 * @category Plugins
 */
export interface SessionAutoResumeDeps {
  bus: EventBusLike;
  sessions: SessionLogLike;
  agents: AgentsLike;
  turnTracking: TurnTrackingLike;
  llm?: LlmLike;
  context?: Context;
}

function callArgs(
  context: Context | undefined,
  args: any[]
): any[] {
  return args.some((value) => value instanceof Context)
    ? args
    : [...args, context ?? new Context()];
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function codeOf(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : typeof code === "number"
    ? String(code)
    : undefined;
}

function continuationMessage(): Record<string, any> {
  return {
    id: `session-auto-resume-${randomUUID()}`,
    role: "user",
    content: [
      { type: "text", text: SESSION_AUTO_RESUME_CONTINUATION_TEXT },
    ],
    source: { kind: "session-auto-resume" },
    createdAt: Date.now(),
  };
}

function stringArray(value: unknown, field: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new SessionAutoResumeValidationError(
      `A recovery decision's "${field}" must be an array of session ids`
    );
  }
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || entry.length === 0) {
      throw new SessionAutoResumeValidationError(
        `A recovery decision's "${field}" contains a non-string session id`
      );
    }
    ids.push(entry);
  }
  return ids;
}

/**
 * @description Normalize and validate a recovery decision payload
 * @param {unknown} value - the raw request body.
 * @returns {{resume: string[]; dismiss: string[]; acknowledge: string[]}} the
 * validated decision.
 * @throws {SessionAutoResumeValidationError} when the payload is not an object
 * or a list contains a non-string.
 * @function normalizeDecision
 * @category Plugins
 */
export function normalizeDecision(value: unknown): {
  resume: string[];
  dismiss: string[];
  acknowledge: string[];
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new SessionAutoResumeValidationError(
      "A recovery decision requires an object body"
    );
  }
  const record = value as Record<string, unknown>;
  return {
    resume: stringArray(record.resume, "resume"),
    dismiss: stringArray(record.dismiss, "dismiss"),
    acknowledge: stringArray(record.acknowledge, "acknowledge"),
  };
}

function toReportItem(item: SessionAutoResumeItem): SessionAutoResumeReportItem {
  return {
    sessionId: item.sessionId,
    ...(item.title ? { title: item.title } : {}),
    status: item.status === "resumed" ? "resumed" : "failed",
    ...(item.error ? { error: item.error } : {}),
    ...(item.errorCode ? { errorCode: item.errorCode } : {}),
  };
}

/**
 * @description Restores sessions the previous process interrupted
 * @summary Registered as `harness-session-auto-resume`. On attach it observes
 * durable session events to keep one marker per session whose turn is open, and
 * starts the recovery run, which applies `policy` (settled process) or
 * `unsettledPolicy` (crash loop) to the markers. A candidate is continued only
 * when the core turn-tracking hook reports an interrupted tail, so a stale
 * marker never starts a duplicate turn. Restorations run through a bounded
 * worker pool (`concurrency`), and each resumed session receives exactly one
 * logged continuation turn.
 * @class SessionAutoResumeService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { SessionAutoResumeService } from "@decaf-ts/harness-session-auto-resume";
 *
 * const service = Service.get<SessionAutoResumeService>("harness-session-auto-resume");
 * console.log(service.view().items);
 * ```
 */
@service(SESSION_AUTO_RESUME_SERVICE_KEY)
export class SessionAutoResumeService extends Service {
  private config: SessionAutoResumeConfig = normalizeSessionAutoResumeConfig();
  private deps?: SessionAutoResumeDeps;
  private coreBus?: EventBusLike;
  private detachBus?: () => void;
  private detachTracking?: () => void;
  private readonly items = new Map<string, SessionAutoResumeItem>();
  private readonly queue: string[] = [];
  private readonly workers = new Set<Promise<void>>();
  private readonly continued = new Set<string>();
  private readonly startedByService = new Set<string>();
  private readonly reports = new Map<string, SessionAutoResumeEarlierRun>();
  private runId = "";
  private startedAt = 0;
  private previousRun: SessionAutoResumePreviousRun = "settled";
  private settleTimer?: ReturnType<typeof setTimeout>;
  private stopping = false;
  private runAbort = new AbortController();
  private statePersistence?: ModelService<AutoResumeState>;
  private markerPersistence?: ModelService<AutoResumeMarker>;
  private reportPersistence?: ModelService<AutoResumeRun>;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Merge a partial configuration over the current one
   * @summary Invalid policies fall back to `ask` and numeric fields clamp to
   * their safe minimums (see {@link normalizeSessionAutoResumeConfig}).
   * @param {Partial<SessionAutoResumeConfig>} config - overrides to apply.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   * @method
   * @memberOf SessionAutoResumeService
   */
  configure(
    config: Partial<SessionAutoResumeConfig>,
    ...args: any[]
  ): void {
    const { log: logger } = this.logCtx(
      callArgs(undefined, args),
      this.configure
    );
    this.config = normalizeSessionAutoResumeConfig({
      ...this.config,
      ...config,
    });
    logger.info("Configured session auto-resume", { ...this.config });
  }

  /**
   * @description The resolved configuration
   * @returns {SessionAutoResumeConfig} a copy of the configuration.
   * @method
   * @memberOf SessionAutoResumeService
   */
  configuration(): SessionAutoResumeConfig {
    return { ...this.config };
  }

  /**
   * @description Forget every auto-resume trace of one conversation
   * @summary Called when the conversation is deleted for good: removes its
   * in-memory item and queue entry and its durable marker.
   * @param {string} sessionId - conversation that was deleted.
   * @param {...any} args - optional decaf context arguments.
   * @returns {Promise<void>}
   * @method
   * @memberOf SessionAutoResumeService
   */
  async forgetSession(sessionId: string, ...args: any[]): Promise<void> {
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    this.items.delete(sessionId);
    const queued = this.queue.indexOf(sessionId);
    if (queued >= 0) this.queue.splice(queued, 1);
    this.continued.delete(sessionId);
    this.startedByService.delete(sessionId);
    await this.deleteMarker(sessionId);
    await this.forgetReports(sessionId, ...args);
    this.publish();
    void args;
  }

  /** Removes the deleted conversation from durable run reports and the live report cache. */
  private async forgetReports(sessionId: string, ...args: any[]): Promise<void> {
    const changed = new Map<string, SessionAutoResumeEarlierRun>();
    for (const [runId, report] of this.reports) {
      const items = report.items.filter((item) => item.sessionId !== sessionId);
      if (items.length !== report.items.length) {
        changed.set(runId, { ...report, items });
      }
    }
    const repo = this.reportRepo();
    const rows = (await repo.select().execute(...args)) as AutoResumeRun[];
    for (const row of rows) {
      const items = Array.isArray(row.items)
        ? row.items.filter((item) => item.sessionId !== sessionId)
        : [];
      if (items.length === (row.items?.length ?? 0)) continue;
      if (items.length === 0) {
        try {
          await repo.delete(row.runId, ...args);
        } catch (error: unknown) {
          if (!(error instanceof NotFoundError)) throw error;
        }
        this.reports.delete(row.runId);
      } else {
        this.reports.set(row.runId, {
          runId: row.runId,
          startedAt: row.startedAt,
          items,
        });
        await repo.update(
          new AutoResumeRun({
            runId: row.runId,
            startedAt: row.startedAt,
            items,
          }),
          ...args
        );
      }
    }
    for (const [runId, report] of changed) {
      if (report.items.length === 0) this.reports.delete(runId);
      else this.reports.set(runId, report);
    }
  }

  /**
   * @description Subscribe to session events and attach the turn tracker
   * @summary Idempotent: a second call detaches the previous subscriptions. The
   * returned disposer removes them. Marker writes happen from the same handler,
   * so a session gains a durable marker only while this plugin is attached.
   * @param {SessionAutoResumeDeps} deps - bus, session log, agents, tracker, and context.
   * @returns {function(): void} a disposer that detaches both subscriptions.
   * @method
   * @memberOf SessionAutoResumeService
   */
  attach(deps: SessionAutoResumeDeps): () => void {
    this.detach();
    this.deps = deps;
    this.stopping = false;
    this.runAbort = new AbortController();
    try {
      this.coreBus = Service.get(
        SESSION_AUTO_RESUME_BUS_KEY
      ) as unknown as EventBusLike;
    } catch {
      // The bundle-scoped bus still supports subscriptions, but live view
      // publication needs the shared bus the controller also observes.
      this.coreBus = deps.bus;
    }
    const subscribeArgs = callArgs(deps.context, []);
    this.detachBus = deps.bus.register(
      SESSION_EVENT_CHANNEL,
      "emit",
      (event: SessionEventLike) => this.handleEvent(event),
      ...subscribeArgs,
      {
        description:
          "Tracks session turn start and end events to maintain crash-recovery markers.",
      }
    );
    try {
      this.detachTracking = deps.turnTracking.attach(
        deps.bus,
        ...subscribeArgs
      );
    } catch (error: unknown) {
      log.warn(
        "Session auto-resume could not attach the turn tracker; tail detection still runs on demand",
        { error: messageOf(error) }
      );
      this.detachTracking = undefined;
    }
    return () => this.detach();
  }

  /**
   * @description Remove the subscriptions without stopping in-flight workers
   * @returns {void}
   * @method
   * @memberOf SessionAutoResumeService
   */
  detach(): void {
    if (this.detachBus) {
      this.detachBus();
      this.detachBus = undefined;
    }
    if (this.detachTracking) {
      this.detachTracking();
      this.detachTracking = undefined;
    }
    this.clearSettleTimer();
  }

  /**
   * @description Start one recovery run
   * @summary Reads the previous settle flag, stores an unsettled state before
   * touching any session, arms the settle timer, loads earlier reports, applies
   * the startup policy to the markers, and pumps the restoration queue.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves once the scan has queued candidates.
   * @method
   * @memberOf SessionAutoResumeService
   */
  async start(...args: any[]): Promise<void> {
    const { log: logger } = (await this.logCtx(args, "start", true)).for(
      this.start
    );
    this.reset();
    const ctxArgs = callArgs(this.deps?.context, args);
    this.runId = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    this.startedAt = Date.now();
    const state = await this.ensureState(...ctxArgs);
    this.previousRun = state.settled ? "settled" : "unsettled";
    await this.setState(
      { settled: false, startedAt: this.startedAt },
      ...ctxArgs
    );
    await this.armSettle(false);
    await this.loadReports(...ctxArgs);
    await this.scan(...ctxArgs);
    logger.info("Session auto-resume scan complete", {
      previousRun: this.previousRun,
      candidates: this.items.size,
      queued: this.queue.length,
    });
    this.publish();
    this.pump();
  }

  /**
   * @description Stop the service and abort in-flight workers
   * @summary Clears the settle timer, detaches subscriptions and aborts the
   * signal of every running restoration. It does not wait for a turn to end:
   * the turn loop receives the signal and stops on its own; a stopped service
   * writes no further markers.
   * @returns {Promise<void>} resolves at once after the abort.
   * @method
   * @memberOf SessionAutoResumeService
   */
  async stop(): Promise<void> {
    this.stopping = true;
    this.runAbort.abort();
    this.queue.length = 0;
    this.detach();
    this.deps = undefined;
  }

  /**
   * @description The current recovery view
   * @returns {SessionAutoResumeView} this run's candidates and earlier reports.
   * @method
   * @memberOf SessionAutoResumeService
   */
  view(): SessionAutoResumeView {
    return {
      previousRun: this.previousRun,
      policy: this.config.policy,
      unsettledPolicy: this.config.unsettledPolicy,
      selectionLimit: this.config.selectionLimit,
      items: [...this.items.values()],
      earlierRuns: [...this.reports.values()]
        .filter((report) => report.runId !== this.runId)
        .sort((left, right) => left.startedAt - right.startedAt),
    };
  }

  /**
   * @description Read the current durable settle flag
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<boolean>} true when the process has settled.
   * @method
   * @memberOf SessionAutoResumeService
   */
  async settleState(...args: any[]): Promise<boolean> {
    const state = await this.ensureState(
      ...callArgs(this.deps?.context, args)
    );
    return state.settled === true;
  }

  /**
   * @description Apply one user decision
   * @summary Queues requested undecided sessions, forgets dismissed undecided
   * sessions, removes dismissed settled items, and deletes acknowledged earlier
   * reports. Ids in any other state are ignored. Returns the next view.
   * @param {unknown} decision - the raw or already-typed decision.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<SessionAutoResumeView>} the view after the decision.
   * @method
   * @memberOf SessionAutoResumeService
   */
  async decide(
    decision: SessionAutoResumeDecision | unknown,
    ...args: any[]
  ): Promise<SessionAutoResumeView> {
    const parsed = normalizeDecision(decision);
    const ctxArgs = callArgs(this.deps?.context, args);
    for (const sessionId of parsed.resume) {
      if (typeof this.deps?.sessions?.assertDeviceMayWrite === "function") {
        await this.deps.sessions.assertDeviceMayWrite(sessionId);
      }
    }
    for (const runId of parsed.acknowledge) {
      await this.deleteReport(runId, ...ctxArgs);
    }
    for (const sessionId of parsed.resume) {
      const item = this.items.get(sessionId);
      if (item?.status !== "awaiting-decision") continue;
      this.items.set(sessionId, { ...item, status: "queued" });
      await this.writeMarker(sessionId, { awaitingDecision: false });
      if (!this.queue.includes(sessionId)) this.queue.push(sessionId);
    }
    for (const sessionId of parsed.dismiss) {
      const status = this.items.get(sessionId)?.status;
      if (status === "awaiting-decision") {
        await this.forget(sessionId);
      } else if (status === "resumed" || status === "failed") {
        this.items.delete(sessionId);
      }
    }
    await this.saveReport(...ctxArgs);
    this.publish();
    this.pump();
    return this.view();
  }

  private reset(): void {
    this.clearSettleTimer();
    this.items.clear();
    this.queue.length = 0;
    this.continued.clear();
    this.startedByService.clear();
    this.reports.clear();
    this.stopping = false;
    this.runAbort = new AbortController();
  }

  private async handleEvent(event: SessionEventLike): Promise<void> {
    try {
      if (this.stopping || !this.deps) return;
      const sessionId =
        typeof event?.sessionId === "string" ? event.sessionId : undefined;
      if (!sessionId) return;
      if (event.type === "turn/start") {
        if (await this.teamConversation(sessionId)) return;
        const item = this.items.get(sessionId);
        if (
          item &&
          (item.status === "awaiting-decision" || item.status === "queued")
        ) {
          this.items.delete(sessionId);
          this.publish();
        } else if (
          item?.status === "resuming" &&
          !this.startedByService.has(sessionId)
        ) {
          this.continued.add(sessionId);
        }
        await this.writeMarker(sessionId, { awaitingDecision: false });
      } else if (
        event.type === "turn/end" ||
        event.type === "turn/interrupted"
      ) {
        await this.deleteMarker(sessionId);
      }
    } catch (error: unknown) {
      log.warn("Session auto-resume could not update a turn marker", {
        error: messageOf(error),
      });
    }
  }

  /** Whether a conversation belongs to a team (a lead orchestration or a task run). */
  private async teamConversation(
    sessionId: string,
    ...args: any[]
  ): Promise<boolean> {
    if (!this.deps) return false;
    try {
      const session = await this.deps.sessions.getSession(sessionId, ...args);
      return Boolean(session?.orchestration || session?.taskId || session?.room);
    } catch {
      return false;
    }
  }

  private async scan(...args: any[]): Promise<void> {
    let markers: AutoResumeMarker[];
    try {
      markers = (await this.markerRepo()
        .select()
        .execute(...args)) as AutoResumeMarker[];
    } catch (error: unknown) {
      log.warn(
        "Session auto-resume could not read markers; no session will be resumed this run",
        { error: messageOf(error) }
      );
      return;
    }
    for (const marker of markers) {
      const sessionId = marker.sessionId;
      if (!sessionId) continue;
      try {
        if (this.deps?.agents.agentStatus(sessionId, ...args) === "running") {
          continue;
        }
      } catch {
        // Status lookup failed; treat the session as not running.
      }
      if (await this.teamConversation(sessionId, ...args)) {
        await this.deleteMarker(sessionId);
        continue;
      }
      const policy = selectStartupPolicy(
        this.previousRun,
        this.config.policy,
        this.config.unsettledPolicy,
        marker.awaitingDecision === true
      );
      if (policy === "off") {
        await this.deleteMarker(sessionId);
        continue;
      }
      this.items.set(sessionId, {
        sessionId,
        ...(marker.title ? { title: marker.title } : {}),
        status: policy === "ask" ? "awaiting-decision" : "queued",
      });
      if (policy === "resume") {
        this.queue.push(sessionId);
      } else {
        await this.writeMarker(sessionId, { awaitingDecision: true });
      }
    }
  }

  private pump(): void {
    while (
      !this.stopping &&
      this.workers.size < this.config.concurrency
    ) {
      const sessionId = this.queue.shift();
      if (sessionId === undefined) return;
      const worker = this.resume(sessionId).finally(() => {
        this.workers.delete(worker);
        this.publish();
        this.pump();
      });
      this.workers.add(worker);
    }
  }

  private async resume(sessionId: string): Promise<void> {
    if (this.items.get(sessionId)?.status !== "queued") return;
    const ctxArgs = callArgs(this.deps?.context, []);
    const signal = this.runAbort.signal;
    try {
      if (typeof this.deps?.sessions?.assertDeviceMayWrite === "function") {
        await this.deps.sessions.assertDeviceMayWrite(sessionId);
      }
      this.updateItem(sessionId, { status: "resuming" });
      if (this.stopping || signal.aborted || !this.deps) {
        this.items.delete(sessionId);
        return;
      }
      if (
        this.continued.has(sessionId) ||
        this.deps.agents.agentStatus(sessionId, ...ctxArgs) === "running"
      ) {
        this.items.delete(sessionId);
        return;
      }
      const tail = await this.deps.turnTracking.tail(
        sessionId,
        ...ctxArgs
      );
      if (!tail.interrupted) {
        await this.forget(sessionId);
        return;
      }
      const armed = await this.armSettle(true);
      if (!armed) {
        this.updateItem(sessionId, {
          status: "failed",
          error: "the restoration start could not be stored",
        });
        return;
      }
      if (this.stopping || signal.aborted || this.continued.has(sessionId)) {
        this.items.delete(sessionId);
        return;
      }
      const session = await this.deps.sessions.getSession(
        sessionId,
        ...ctxArgs
      );
      const model =
        (session.model && session.model.trim().length > 0
          ? session.model.trim()
          : undefined) ?? this.deps.llm?.modelName;
      const message = continuationMessage();
      this.startedByService.add(sessionId);
      await this.deps.agents.runTurn(
        sessionId,
        {
          content: SESSION_AUTO_RESUME_CONTINUATION_TEXT,
          message,
        },
        { ...(model ? { model } : {}), signal },
        ...ctxArgs
      );
      if (this.stopping || signal.aborted) return;
      await this.deleteMarker(sessionId);
      this.updateItem(sessionId, { status: "resumed" });
      log.info(`Resumed interrupted session "${sessionId}"`, {
        runId: this.runId,
      });
    } catch (error: unknown) {
      if (this.stopping || signal.aborted) return;
      const errorCode = codeOf(error);
      try {
        await this.deleteMarker(sessionId);
      } catch {
        // A failed marker deletion must not mask the restoration failure.
      }
      this.updateItem(sessionId, {
        status: "failed",
        error: messageOf(error),
        ...(errorCode ? { errorCode } : {}),
      });
      log.warn(`Could not resume interrupted session "${sessionId}"`, {
        error: messageOf(error),
        errorCode,
      });
    } finally {
      this.startedByService.delete(sessionId);
      this.continued.delete(sessionId);
    }
  }

  private updateItem(
    sessionId: string,
    change: Pick<SessionAutoResumeItem, "status"> &
      Partial<Pick<SessionAutoResumeItem, "title" | "error" | "errorCode">>
  ): void {
    const current = this.items.get(sessionId);
    if (!current) return;
    const title = change.title ?? current.title;
    const next: SessionAutoResumeItem = {
      sessionId,
      status: change.status,
      ...(title ? { title } : {}),
      ...(change.error ? { error: change.error } : {}),
      ...(change.errorCode ? { errorCode: change.errorCode } : {}),
    };
    this.items.set(sessionId, next);
    if (next.status === "resumed" || next.status === "failed") {
      void this.saveReport();
    }
    this.publish();
  }

  private async forget(sessionId: string): Promise<void> {
    this.items.delete(sessionId);
    try {
      await this.deleteMarker(sessionId);
    } catch (error: unknown) {
      log.warn(`Could not forget the marker of "${sessionId}"`, {
        error: messageOf(error),
      });
    }
    this.publish();
  }

  private publish(): void {
    if (!this.deps) return;
    const bus = this.coreBus ?? this.deps.bus;
    void Promise.resolve(
      bus.dispatch(SESSION_AUTO_RESUME_EVENT_CHANNEL, this.view())
    ).catch(() => undefined);
  }

  private async armSettle(write: boolean): Promise<boolean> {
    this.clearSettleTimer();
    if (write) {
      try {
        await this.setState({ settled: false });
      } catch (error: unknown) {
        log.warn("Could not store the unsettled recovery state", {
          error: messageOf(error),
        });
        return false;
      }
    }
    this.settleTimer = setTimeout(() => {
      this.settleTimer = undefined;
      void this.setState({ settled: true }).catch((error: unknown) => {
        log.warn("Could not store the settled recovery state", {
          error: messageOf(error),
        });
      });
    }, this.config.settleMs);
    if (
      this.settleTimer &&
      typeof (this.settleTimer as { unref?: () => void }).unref === "function"
    ) {
      (this.settleTimer as { unref: () => void }).unref();
    }
    return true;
  }

  private clearSettleTimer(): void {
    if (this.settleTimer !== undefined) {
      clearTimeout(this.settleTimer);
      this.settleTimer = undefined;
    }
  }

  private async ensureState(...args: any[]): Promise<AutoResumeState> {
    const repo = this.stateRepo();
    try {
      return await repo.read(SESSION_AUTO_RESUME_STATE_ID, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      return repo.create(
        new AutoResumeState({
          id: SESSION_AUTO_RESUME_STATE_ID,
          settled: true,
          startedAt: Date.now(),
          updatedAt: Date.now(),
        }),
        ...args
      );
    }
  }

  private enqueueWrite<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(operation);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private setState(
    patch: Partial<Pick<AutoResumeState, "settled" | "startedAt">>,
    ...args: any[]
  ): Promise<AutoResumeState> {
    return this.enqueueWrite(async () => {
      const current = await this.ensureState(...args);
      const next = new AutoResumeState({
        id: SESSION_AUTO_RESUME_STATE_ID,
        settled: patch.settled ?? current.settled,
        startedAt: patch.startedAt ?? current.startedAt,
        updatedAt: Date.now(),
      });
      return this.stateRepo().update(next, ...args);
    });
  }

  private async writeMarker(
    sessionId: string,
    patch: Partial<Pick<AutoResumeMarker, "title" | "awaitingDecision">>
  ): Promise<void> {
    if (await this.teamConversation(sessionId)) return;
    const repo = this.markerRepo();
    const args = callArgs(this.deps?.context, []);
    let current: AutoResumeMarker | undefined;
    try {
      current = await repo.read(sessionId, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
    }
    if (current) {
      const next = new AutoResumeMarker({
        sessionId,
        title: patch.title ?? current.title,
        awaitingDecision:
          patch.awaitingDecision ?? current.awaitingDecision === true,
        updatedAt: Date.now(),
      });
      await repo.update(next, ...args);
      return;
    }
    await repo.create(
      new AutoResumeMarker({
        sessionId,
        ...(patch.title ? { title: patch.title } : {}),
        awaitingDecision: patch.awaitingDecision === true,
        updatedAt: Date.now(),
      }),
      ...args
    );
  }

  private async deleteMarker(sessionId: string): Promise<void> {
    try {
      await this.markerRepo().delete(
        sessionId,
        ...callArgs(this.deps?.context, [])
      );
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return;
      throw error;
    }
  }

  private async loadReports(...args: any[]): Promise<void> {
    try {
      const rows = (await this.reportRepo()
        .select()
        .execute(...args)) as AutoResumeRun[];
      for (const row of rows) {
        if (!row?.runId || row.runId === this.runId) continue;
        this.reports.set(row.runId, {
          runId: row.runId,
          startedAt: row.startedAt,
          items: Array.isArray(row.items) ? row.items : [],
        });
      }
    } catch (error: unknown) {
      log.warn("Could not load earlier auto-resume reports", {
        error: messageOf(error),
      });
    }
  }

  private saveReport(...args: any[]): Promise<void> {
    return this.enqueueWrite(async () => {
      const items = [...this.items.values()]
        .filter(
          (item) => item.status === "resumed" || item.status === "failed"
        )
        .map(toReportItem);
      if (items.length === 0) {
        await this.deleteReportRow(this.runId, ...args);
        return;
      }
      const repo = this.reportRepo();
      const run = new AutoResumeRun({
        runId: this.runId,
        startedAt: this.startedAt,
        items,
      });
      try {
        const existing = await repo.read(this.runId, ...args);
        if (existing) {
          await repo.update(run, ...args);
          return;
        }
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
      await repo.create(run, ...args);
    }).catch((error: unknown) => {
      log.warn("Could not save the auto-resume run report", {
        error: messageOf(error),
      });
    });
  }

  private async deleteReport(runId: string, ...args: any[]): Promise<void> {
    this.reports.delete(runId);
    await this.deleteReportRow(runId, ...args);
  }

  private async deleteReportRow(runId: string, ...args: any[]): Promise<void> {
    try {
      await this.reportRepo().delete(runId, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return;
      throw error;
    }
  }

  private stateRepo(): ModelService<AutoResumeState> {
    if (!this.statePersistence) {
      this.statePersistence = ModelService.forModel<
        AutoResumeState,
        ModelService<AutoResumeState>
      >(AutoResumeState);
    }
    return this.statePersistence;
  }

  private markerRepo(): ModelService<AutoResumeMarker> {
    if (!this.markerPersistence) {
      this.markerPersistence = ModelService.forModel<
        AutoResumeMarker,
        ModelService<AutoResumeMarker>
      >(AutoResumeMarker);
    }
    return this.markerPersistence;
  }

  private reportRepo(): ModelService<AutoResumeRun> {
    if (!this.reportPersistence) {
      this.reportPersistence = ModelService.forModel<
        AutoResumeRun,
        ModelService<AutoResumeRun>
      >(AutoResumeRun);
    }
    return this.reportPersistence;
  }
}
