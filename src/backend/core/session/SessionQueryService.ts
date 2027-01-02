import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { Service, service } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import { SESSION_EVENT_CHANNEL, type EventBus } from "../events/EventBus";
import type { Session, SessionEvent } from "../../../shared/session/models";
import type { SessionLogService } from "./SessionLogService";
import {
  DEFAULT_SESSION_TITLE_MAX_BYTES,
  foldSessionTitle,
  normalizeSessionTitle,
  type SessionTitleSnapshot,
} from "./titles";
import type { SessionStatsProjection } from "../../../shared/session/projections/interfaces";
import {
  projectSessionStats,
  rebuildSessionProjections,
} from "../../../shared/session/projections/stats";
import { DEFAULT_READ_WINDOW_MAX } from "./query/constants";
import {
  asSeqList,
  buildSessionEventRecords,
  buildSessionEventSearchDocuments,
  callIdOf,
  callNameOf,
  collectOrphanSteps,
  compileSessionTextFilter,
  filterSessionEventDocuments,
  filterSessionRecords,
  latestStep,
  stepIdOf,
  toEpoch,
  toEventRecord,
  turnIdOf,
} from "./query/helpers";
import type {
  SessionEventReadRequest,
  SessionEventRecord,
  SessionEventSearchDocument,
  SessionEventSearchRequest,
  SessionEventTrace,
  SessionEventTraceLink,
  SessionEventWindow,
  SessionLogTrace,
  SessionProjectionSnapshot,
  SessionQueryConfig,
  SessionQueryDependencies,
  SessionReadResult,
  SessionRecord,
  SessionStepTrace,
  SessionToolCallTrace,
  SessionTurnTrace,
} from "./query/interfaces";
import type {
  SessionEventResultFilter,
  SessionResultFilter,
} from "./query/types";
import {
  SessionSearchIndex,
  countTokenHits,
  tokenize,
} from "./query/SessionSearchIndex";

/**
 * @description Live-preferred query, trace, and projection service over the session log
 * @summary Reads are detached clones of one consistent log snapshot. Exact
 * reads, filters, and traces work regardless of storage; the optional token
 * index accelerates ranked membership search and is always rebuildable from
 * the durable log. Titles are folded from `session/title` events so a rename is
 * visible even if the stored session row has not caught up.
 * @class SessionQueryService
 * @category Session
 * @example
 * ```typescript
 * const query = new SessionQueryService();
 * query.initialize({ sessions });
 * const sessions = await query.filterSessions([{ kind: "title", text: "deploy" }]);
 * const events = await query.filterEvents(sessionId, [{ kind: "type", values: ["tool/call"] }]);
 * const { stats } = await query.rebuildProjections(sessionId);
 * ```
 */
@service("harness-session-query")
export class SessionQueryService extends Service {
  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  private sessionsRef?: SessionLogService;
  private bus?: EventBus;
  private busDisposer?: () => void;
  private enableIndex = true;
  private readWindowMax = DEFAULT_READ_WINDOW_MAX;
  private readonly index = new SessionSearchIndex();
  private readonly indexedRevision = new Map<string, number>();

  constructor() {
    super();
  }

  private get sessionLog(): SessionLogService {
    return this.sessionsRef ?? this.injectedSessions;
  }

  /**
   * @description Configure the query service
   * @param {SessionQueryDependencies} [deps] - optional session log and bus. A
   * bus keeps a built token index consistent as events append.
   * @param {SessionQueryConfig} [config] - index and read-window options.
   * @param {...MaybeContextualArg} args - unused contextual args.
   * @return {function(): void} a disposer detaching the bus and clearing the index.
   * @method
   * @memberOf SessionQueryService
   */
  initialize(
    deps: SessionQueryDependencies = {},
    config: SessionQueryConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (typeof config.enableFullTextIndex === "boolean") {
      this.enableIndex = config.enableFullTextIndex;
    }
    if (config.readWindowMax !== undefined) {
      if (
        !Number.isInteger(config.readWindowMax) ||
        config.readWindowMax <= 0
      ) {
        throw new HarnessError(
          "session query readWindowMax must be a positive integer",
          "SessionQueryError",
          400
        );
      }
      this.readWindowMax = config.readWindowMax;
    }
    this.detach();
    if (deps.bus) this.attach(deps.bus);
    void args;
    return () => {
      this.detach();
      this.sessionsRef = undefined;
      this.index.clear();
      this.indexedRevision.clear();
    };
  }

  /**
   * @description Keep a built token index consistent with appended events
   * @param {EventBus} bus - the live harness event bus.
   * @return {function(): void} a disposer unsubscribing this listener.
   * @method
   * @memberOf SessionQueryService
   */
  attach(bus: EventBus): () => void {
    this.detach();
    this.bus = bus;
    const dispose = bus.register(
      SESSION_EVENT_CHANNEL,
      "emit",
      (event: SessionEvent) => this.indexAppended(event)
    );
    const disposer = () => {
      dispose();
      if (this.busDisposer === disposer) this.busDisposer = undefined;
      this.bus = undefined;
    };
    this.busDisposer = disposer;
    return disposer;
  }

  /**
   * @description Stop keeping the token index consistent
   * @return {void}
   * @method
   * @memberOf SessionQueryService
   */
  detach(): void {
    const disposer = this.busDisposer;
    this.busDisposer = undefined;
    if (disposer) disposer();
    this.bus = undefined;
  }

  /**
   * @description Drop the token index of one conversation
   * @summary Called when the conversation is deleted for good so its search
   * documents cannot be found again.
   * @param {string} sessionId - conversation whose index leaves.
   * @return {void}
   * @method
   * @memberOf SessionQueryService
   */
  forgetSession(sessionId: string): void {
    this.index.clearSession(sessionId);
    this.indexedRevision.delete(sessionId);
  }

  /**
   * @description List every logical session, newest first
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionRecord[]>} detached records.
   * @method
   * @memberOf SessionQueryService
   */
  async listSessions(
    ...args: MaybeContextualArg<any>
  ): Promise<SessionRecord[]> {
    const sessions = await this.sessionLog.listSessions(...args);
    const records: SessionRecord[] = [];
    for (const session of sessions) {
      const collected = await this.collect(session, ...args);
      records.push(collected.record);
    }
    return records;
  }

  /**
   * @description List sessions matching every supplied filter
   * @param {SessionResultFilter[]} [filters] - ANDed predicates.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionRecord[]>} matching records, newest first.
   * @method
   * @memberOf SessionQueryService
   */
  async filterSessions(
    filters: readonly SessionResultFilter[] = [],
    ...args: MaybeContextualArg<any>
  ): Promise<SessionRecord[]> {
    return filterSessionRecords(await this.listSessions(...args), filters);
  }

  /**
   * @description Read one session record
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionRecord>} the detached record.
   * @method
   * @memberOf SessionQueryService
   */
  async getSessionRecord(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionRecord> {
    const session = await this.sessionLog.getSession(sessionId, ...args);
    return (await this.collect(session, ...args)).record;
  }

  /**
   * @description Read a session, its record, and its complete raw log
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionReadResult>} the detached session read.
   * @method
   * @memberOf SessionQueryService
   */
  async readSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionReadResult> {
    const session = await this.sessionLog.getSession(sessionId, ...args);
    const collected = await this.collect(session, ...args);
    return collected;
  }

  /**
   * @description List lightweight records for a session's events
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEventRecord[]>} records in ascending seq order.
   * @method
   * @memberOf SessionQueryService
   */
  async listEvents(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEventRecord[]> {
    const events = await this.sessionLog.history(sessionId, ...args);
    return buildSessionEventRecords(sessionId, events);
  }

  /**
   * @description Filter a session's semantic event documents
   * @param {string} sessionId - the session to inspect.
   * @param {SessionEventResultFilter[]} [filters] - ANDed predicates.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEventSearchDocument[]>} matching documents.
   * @method
   * @memberOf SessionQueryService
   */
  async filterEvents(
    sessionId: string,
    filters: readonly SessionEventResultFilter[] = [],
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEventSearchDocument[]> {
    const events = await this.sessionLog.history(sessionId, ...args);
    const documents = buildSessionEventSearchDocuments(sessionId, events);
    return filterSessionEventDocuments(documents, filters);
  }

  /**
   * @description Search one session's event text
   * @summary Uses the token index when enabled, otherwise a literal scan. Both
   * paths AND the query tokens and then apply the supplied metadata filters;
   * results are ordered by token hits, then seq.
   * @param {string} sessionId - the session to search.
   * @param {SessionEventSearchRequest} request - query, filters, and limit.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEventSearchDocument[]>} matching documents.
   * @method
   * @memberOf SessionQueryService
   */
  async searchEvents(
    sessionId: string,
    request: SessionEventSearchRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEventSearchDocument[]> {
    const query = typeof request?.query === "string" ? request.query.trim() : "";
    if (query.length === 0) {
      throw new HarnessError(
        "session search query must contain non-whitespace text",
        "SessionQueryError",
        400
      );
    }
    const limit = request.limit;
    if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
      throw new HarnessError(
        "session search limit must be a positive integer",
        "SessionQueryError",
        400
      );
    }

    const events = await this.sessionLog.history(sessionId, ...args);
    const documents = buildSessionEventSearchDocuments(sessionId, events);
    let matched: SessionEventSearchDocument[];
    if (this.enableIndex) {
      this.ensureIndex(sessionId, events);
      const seqs = this.index.query(sessionId, query);
      matched = documents.filter((document) => seqs.has(document.seq));
    } else {
      const pattern = compileSessionTextFilter(query);
      matched = documents.filter((document) => pattern.test(document.text));
    }
    matched = filterSessionEventDocuments(matched, request.filters ?? []);
    const queryTokens = tokenize(query);
    matched.sort((left, right) => {
      const leftHits = countTokenHits(this.index, sessionId, left, queryTokens);
      const rightHits = countTokenHits(this.index, sessionId, right, queryTokens);
      return rightHits - leftHits || left.seq - right.seq;
    });
    return limit === undefined ? matched : matched.slice(0, limit);
  }

  /**
   * @description Search session titles and event text across the corpus
   * @param {string} query - literal text to find.
   * @param {SessionResultFilter[]} [filters] - pre-search session predicates.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionRecord[]>} matching session records.
   * @method
   * @memberOf SessionQueryService
   */
  async searchSessions(
    query: string,
    filters: readonly SessionResultFilter[] = [],
    ...args: MaybeContextualArg<any>
  ): Promise<SessionRecord[]> {
    const pattern = compileSessionTextFilter(query);
    const records = await this.filterSessions(filters, ...args);
    const matches: SessionRecord[] = [];
    for (const record of records) {
      if (pattern.test(record.title)) {
        matches.push(record);
        continue;
      }
      const events = await this.sessionLog.history(record.sessionId, ...args);
      const documents = buildSessionEventSearchDocuments(
        record.sessionId,
        events
      );
      if (documents.some((document) => pattern.test(document.text))) {
        matches.push(record);
      }
    }
    return matches;
  }

  /**
   * @description Read one event plus a bounded raw-log window
   * @param {SessionEventReadRequest} request - session, seq, and window sizes.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEventWindow>} the target and its window.
   * @method
   * @memberOf SessionQueryService
   */
  async readEvent(
    request: SessionEventReadRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEventWindow> {
    const before = request.before ?? 0;
    const after = request.after ?? 0;
    if (
      !Number.isInteger(before) ||
      !Number.isInteger(after) ||
      before < 0 ||
      after < 0 ||
      before > this.readWindowMax ||
      after > this.readWindowMax
    ) {
      throw new HarnessError(
        `session event read window must be between 0 and ${this.readWindowMax}`,
        "SessionQueryError",
        400
      );
    }
    const collected = await this.readSession(request.sessionId, ...args);
    const index = collected.events.findIndex(
      (event) => event.seq === request.seq
    );
    if (index === -1) {
      throw new HarnessError(
        `session "${request.sessionId}" has no event at seq ${request.seq}`,
        "SessionEventNotFound",
        404
      );
    }
    const startIndex = Math.max(0, index - before);
    const endIndex = Math.min(collected.events.length - 1, index + after);
    const window = collected.events.slice(startIndex, endIndex + 1);
    return {
      session: collected.record,
      target: collected.events[index],
      events: window,
      startSeq: window[0].seq,
      endSeq: window[window.length - 1].seq,
    };
  }

  /**
   * @description Trace one event's tool pairing, turn/step, and citations
   * @param {Object} request - the target event.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEventTrace>} the traced relationships.
   * @method
   * @memberOf SessionQueryService
   */
  async traceEvent(
    request: { sessionId: string; seq: number },
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEventTrace> {
    const collected = await this.readSession(request.sessionId, ...args);
    const target = collected.events.find(
      (event) => event.seq === request.seq
    );
    if (!target) {
      throw new HarnessError(
        `session "${request.sessionId}" has no event at seq ${request.seq}`,
        "SessionEventNotFound",
        404
      );
    }
    const targetPayload = (target.payload ?? {}) as Record<string, any>;
    const callId = callIdOf(targetPayload);
    const turnId = turnIdOf(targetPayload);
    const stepId = stepIdOf(targetPayload, turnId);
    const sourceEventSeqs = asSeqList(targetPayload.sourceEventSeqs);
    const sourceSet = new Set(sourceEventSeqs);
    const derivedEventSeqs: number[] = [];
    const links: SessionEventTraceLink[] = [];
    const seen = new Set<string>();
    const addLink = (kind: SessionEventTraceLink["kind"], event: SessionEvent) => {
      if (event.seq === target.seq) return;
      const key = `${kind}:${event.seq}`;
      if (seen.has(key)) return;
      seen.add(key);
      links.push({ kind, seq: event.seq, type: event.type });
    };

    for (const event of collected.events) {
      const payload = (event.payload ?? {}) as Record<string, any>;
      if (
        callId &&
        (event.type === "tool/call" || event.type === "tool/result") &&
        callIdOf(payload) === callId
      ) {
        addLink(
          event.type === "tool/call" ? "tool-call" : "tool-result",
          event
        );
      }
      if (sourceSet.has(event.seq)) addLink("source", event);
      if (event.seq > target.seq) {
        const cited = asSeqList(payload.sourceEventSeqs);
        if (cited.includes(target.seq)) {
          derivedEventSeqs.push(event.seq);
          addLink("derived", event);
        }
      }
      const eventTurn = turnIdOf(payload);
      if (turnId && eventTurn === turnId) addLink("turn", event);
      const eventStep = stepIdOf(payload, eventTurn);
      if (stepId && eventStep === stepId) addLink("step", event);
    }

    links.sort((left, right) => left.seq - right.seq);
    return {
      sessionId: request.sessionId,
      target: toEventRecord(target),
      ...(callId ? { callId } : {}),
      ...(turnId ? { turnId } : {}),
      ...(stepId ? { stepId } : {}),
      sourceEventSeqs,
      derivedEventSeqs,
      related: links,
    };
  }

  /**
   * @description Trace a session log into turns, steps, and tool calls
   * @param {string} sessionId - the session to trace.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionLogTrace>} the structured trace.
   * @method
   * @memberOf SessionQueryService
   */
  async traceSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionLogTrace> {
    const collected = await this.readSession(sessionId, ...args);
    const turns: SessionTurnTrace[] = [];
    const stepsByCall = new Map<string, SessionToolCallTrace>();
    let currentTurn: SessionTurnTrace | undefined;
    let currentStep: SessionStepTrace | undefined;

    const turnFor = (turnId: string | undefined): SessionTurnTrace => {
      if (turnId !== undefined) {
        const existing = turns.find((turn) => turn.turnId === turnId);
        if (existing) return existing;
      }
      if (currentTurn) return currentTurn;
      currentTurn = {
        ...(turnId ? { turnId } : {}),
        startSeq: -1,
        steps: [],
      };
      turns.push(currentTurn);
      return currentTurn;
    };

    for (const event of collected.events) {
      const payload = (event.payload ?? {}) as Record<string, any>;
      const turnId = turnIdOf(payload);
      const stepId = stepIdOf(payload, turnId);
      switch (event.type) {
        case "turn/start": {
          currentTurn = {
            ...(turnId ? { turnId } : {}),
            startSeq: event.seq,
            steps: [],
          };
          turns.push(currentTurn);
          currentStep = undefined;
          break;
        }
        case "turn/end": {
          const turn = turnFor(turnId);
          if (turn.startSeq === -1) turn.startSeq = event.seq;
          turn.endSeq = event.seq;
          currentStep = undefined;
          break;
        }
        case "step/start": {
          const turn = turnFor(turnId);
          currentStep = {
            ...(stepId ? { stepId } : {}),
            startSeq: event.seq,
            ...(typeof payload.model === "string"
              ? { model: payload.model }
              : {}),
            toolCalls: [],
          };
          turn.steps.push(currentStep);
          break;
        }
        case "step/end": {
          if (!currentStep && stepId) {
            currentStep = {
              stepId,
              startSeq: event.seq,
              toolCalls: [],
            };
            turnFor(turnId).steps.push(currentStep);
          }
          if (currentStep) currentStep.endSeq = event.seq;
          currentStep = undefined;
          break;
        }
        case "tool/call": {
          const callId = callIdOf(payload);
          if (!callId) break;
          const step = currentStep ?? latestStep(turnFor(turnId));
          if (!step) break;
          const trace: SessionToolCallTrace = {
            callId,
            ...(callNameOf(payload) ? { name: callNameOf(payload) } : {}),
            callSeq: event.seq,
          };
          step.toolCalls.push(trace);
          stepsByCall.set(callId, trace);
          break;
        }
        case "tool/result": {
          const callId = callIdOf(payload);
          if (!callId) break;
          const trace = stepsByCall.get(callId);
          if (trace) trace.resultSeq = event.seq;
          break;
        }
        default:
          break;
      }
    }

    if (turns.length === 0) {
      for (const step of collectOrphanSteps(collected.events)) {
        turns.push({
          startSeq: step.startSeq,
          steps: [step],
        });
      }
    }

    for (const turn of turns) {
      if (turn.startSeq === -1) {
        turn.startSeq = turn.steps.length
          ? turn.steps[0].startSeq
          : collected.events.length
            ? collected.events[0].seq
            : -1;
      }
    }

    return {
      sessionId,
      title: collected.record.title,
      turns,
      eventCount: collected.events.length,
      lastSeq: collected.record.lastSeq,
    };
  }

  /**
   * @description Fold a session's conversation statistics
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionStatsProjection>} accurate whole-log statistics.
   * @method
   * @memberOf SessionQueryService
   */
  async stats(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionStatsProjection> {
    const collected = await this.readSession(sessionId, ...args);
    return projectSessionStats(collected.events, {
      sessionId,
      model: collected.session.model || undefined,
    });
  }

  /**
   * @description Rebuild token, pressure, and stats projections from the log
   * @param {string} sessionId - the session to rebuild.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionProjectionSnapshot>} the rebuilt projections.
   * @method
   * @memberOf SessionQueryService
   */
  async rebuildProjections(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionProjectionSnapshot> {
    const collected = await this.readSession(sessionId, ...args);
    return rebuildSessionProjections(collected.events, {
      sessionId,
      model: collected.session.model || undefined,
    });
  }

  /**
   * @description Read the latest folded title for a session
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionTitleSnapshot | undefined>} the latest title.
   * @method
   * @memberOf SessionQueryService
   */
  async readTitle(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTitleSnapshot | undefined> {
    const events = await this.sessionLog.history(sessionId, ...args);
    const folded = foldSessionTitle(events);
    if (folded) return folded;
    const session = await this.sessionLog.getSession(sessionId, ...args);
    const title = normalizeSessionTitle(
      session.title ?? "",
      DEFAULT_SESSION_TITLE_MAX_BYTES
    );
    if (title.length === 0) return undefined;
    return {
      title,
      messageSeqs: [],
      source: { kind: "fallback" },
      eventSeq: -1,
      updatedAt: toEpoch(session.updatedAt ?? session.createdAt),
    };
  }

  /**
   * @description Rebuild one session's token index from its durable log
   * @param {string} sessionId - the session to reindex.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<number>} the number of indexed documents.
   * @method
   * @memberOf SessionQueryService
   */
  async rebuildIndex(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    const events = await this.sessionLog.history(sessionId, ...args);
    const documents = buildSessionEventSearchDocuments(sessionId, events);
    this.index.rebuild(sessionId, documents);
    this.indexedRevision.set(
      sessionId,
      events.length ? events[events.length - 1].seq : -1
    );
    return documents.length;
  }

  private async collect(
    session: Session,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionReadResult> {
    const events = await this.sessionLog.history(session.sessionId, ...args);
    const folded = foldSessionTitle(events);
    const record: SessionRecord = {
      sessionId: session.sessionId,
      title: folded?.title ?? session.title ?? "",
      status: session.status,
      model: session.model ?? "",
      createdAt: toEpoch(session.createdAt),
      updatedAt: toEpoch(session.updatedAt ?? session.createdAt),
      live: true,
      persisted: true,
      ...(folded ? { titleSource: folded.source } : {}),
      eventCount: events.length,
      lastSeq: events.length ? events[events.length - 1].seq : -1,
    };
    return { session, record, events };
  }

  private ensureIndex(sessionId: string, events: readonly SessionEvent[]): void {
    const revision = events.length ? events[events.length - 1].seq : -1;
    if (this.indexedRevision.get(sessionId) === revision) return;
    this.index.rebuild(
      sessionId,
      buildSessionEventSearchDocuments(sessionId, events)
    );
    this.indexedRevision.set(sessionId, revision);
  }

  private indexAppended(event: SessionEvent): void {
    if (!this.enableIndex || !event?.sessionId) return;
    if (!this.indexedRevision.has(event.sessionId)) return;
    const documents = buildSessionEventSearchDocuments(event.sessionId, [event]);
    for (const document of documents) this.index.add(document);
    this.indexedRevision.set(event.sessionId, event.seq);
  }
}
