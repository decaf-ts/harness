import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { Service, service } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import { SESSION_EVENT_CHANNEL, type EventBus } from "../events/EventBus";
import {
  deriveMessageFromEvent,
  type LlmContent,
  type Session,
  type SessionEvent,
  type SessionStatus,
} from "../../../shared/session/models";
import type { SessionLogService } from "./SessionLogService";
import {
  DEFAULT_SESSION_TITLE_MAX_BYTES,
  foldSessionTitle,
  normalizeSessionTitle,
  type SessionTitleSnapshot,
  type SessionTitleSource,
} from "./titles";
import type {
  SessionPressureProjection,
  SessionStatsProjection,
  TokenMeasurement,
} from "../../../shared/session/projections/interfaces";
import {
  rebuildSessionProjections,
  projectSessionStats,
} from "../../../shared/session/projections/stats";

/**
 * @description Whether an event contributes to the current model surface
 * @summary `current` events derive a model message, `shadowed` events were
 * replaced by a later event, and `log-only` events are structural trace data.
 * @typedef SessionEventSurface
 * @category Session
 */
export type SessionEventSurface = "current" | "shadowed" | "log-only";

/**
 * @description Inclusive numeric interval used by time and sequence filters
 * @interface SessionResultRange
 * @category Session
 */
export interface SessionResultRange {
  from?: number;
  to?: number;
}

/*
 * One logical-session predicate. A filter array is ANDed; `values` within one
 * clause are ORed. `title` performs a literal, case-insensitive,
 * whitespace-flexible scan. The public typedef is declared at the end of this
 * file using better-docs-compatible syntax.
 */
export type SessionResultFilter =
  | { kind: "id"; values: readonly string[] }
  | { kind: "status"; values: readonly SessionStatus[] }
  | { kind: "model"; values: readonly string[] }
  | ({ kind: "created-at" } & SessionResultRange)
  | { kind: "title"; text: string };

/*
 * One event predicate. A filter array is ANDed; list-valued clauses are ORed.
 * `text` is a literal case-insensitive scan of extracted semantic text. The
 * public typedef is declared at the end of this file using
 * better-docs-compatible syntax.
 */
export type SessionEventResultFilter =
  | ({ kind: "seq" } & SessionResultRange)
  | ({ kind: "time" } & SessionResultRange)
  | { kind: "type"; values: readonly string[] }
  | { kind: "surface"; values: readonly SessionEventSurface[] }
  | { kind: "text"; text: string };

/**
 * @description Detached logical-session record
 * @interface SessionRecord
 * @category Session
 */
export interface SessionRecord {
  sessionId: string;
  title: string;
  status: SessionStatus;
  model: string;
  createdAt: number;
  updatedAt: number;
  /** Present in this log-backed corpus. */
  live: boolean;
  /** Present in the durable log-backed corpus. */
  persisted: boolean;
  titleSource?: SessionTitleSource;
  eventCount: number;
  lastSeq: number;
}

/**
 * @description Lightweight per-event record
 * @interface SessionEventRecord
 * @category Session
 */
export interface SessionEventRecord {
  sessionId: string;
  seq: number;
  type: string;
  time: number;
  surface: SessionEventSurface;
}

/**
 * @description Searchable semantic document derived from one event
 * @interface SessionEventSearchDocument
 * @category Session
 */
export interface SessionEventSearchDocument extends SessionEventRecord {
  text: string;
}

/**
 * @description Full session read: the row, its derived record, and its raw log
 * @interface SessionReadResult
 * @category Session
 */
export interface SessionReadResult {
  session: Session;
  record: SessionRecord;
  events: SessionEvent[];
}

/**
 * @description Request for one event plus a bounded raw-log window
 * @interface SessionEventReadRequest
 * @category Session
 */
export interface SessionEventReadRequest {
  sessionId: string;
  seq: number;
  before?: number;
  after?: number;
}

/**
 * @description Full target event and its bounded raw-log context
 * @interface SessionEventWindow
 * @category Session
 */
export interface SessionEventWindow {
  session: SessionRecord;
  target: SessionEvent;
  events: SessionEvent[];
  startSeq: number;
  endSeq: number;
}

/**
 * @description One relationship discovered while tracing an event
 * @interface SessionEventTraceLink
 * @category Session
 */
export interface SessionEventTraceLink {
  kind:
    | "tool-call"
    | "tool-result"
    | "source"
    | "derived"
    | "turn"
    | "step";
  seq: number;
  type: string;
}

/**
 * @description Relationships for one traced event
 * @interface SessionEventTrace
 * @category Session
 */
export interface SessionEventTrace {
  sessionId: string;
  target: SessionEventRecord;
  callId?: string;
  turnId?: string;
  stepId?: string;
  sourceEventSeqs: number[];
  derivedEventSeqs: number[];
  related: SessionEventTraceLink[];
}

/**
 * @description One tool call within a traced step
 * @interface SessionToolCallTrace
 * @category Session
 */
export interface SessionToolCallTrace {
  callId: string;
  name?: string;
  callSeq: number;
  resultSeq?: number;
}

/**
 * @description One step within a traced session turn
 * @interface SessionStepTrace
 * @category Session
 */
export interface SessionStepTrace {
  stepId?: string;
  startSeq: number;
  endSeq?: number;
  model?: string;
  toolCalls: SessionToolCallTrace[];
}

/**
 * @description One turn within a traced session log
 * @interface SessionTurnTrace
 * @category Session
 */
export interface SessionTurnTrace {
  turnId?: string;
  startSeq: number;
  endSeq?: number;
  steps: SessionStepTrace[];
}

/**
 * @description Structured turn/step/tool trace of a session log
 * @interface SessionLogTrace
 * @category Session
 */
export interface SessionLogTrace {
  sessionId: string;
  title: string;
  turns: SessionTurnTrace[];
  eventCount: number;
  lastSeq: number;
}

/**
 * @description Request for literal-text event search
 * @interface SessionEventSearchRequest
 * @category Session
 */
export interface SessionEventSearchRequest {
  query: string;
  filters?: readonly SessionEventResultFilter[];
  limit?: number;
}

/**
 * @description Configuration for {@link SessionQueryService}
 * @interface SessionQueryConfig
 * @category Session
 */
export interface SessionQueryConfig {
  /** Maintain an in-memory token index for search. Defaults to true. */
  enableFullTextIndex?: boolean;
  /** Maximum accepted `before`/`after` window on {@link SessionQueryService.readEvent}. Defaults to 50. */
  readWindowMax?: number;
}

/**
 * @description Dependencies accepted by {@link SessionQueryService.initialize}
 * @interface SessionQueryDependencies
 * @category Session
 */
export interface SessionQueryDependencies {
  sessions?: SessionLogService;
  bus?: EventBus;
}

/**
 * @description Rebuilt derived state for one session
 * @interface SessionProjectionSnapshot
 * @category Session
 */
export interface SessionProjectionSnapshot {
  measurement: TokenMeasurement;
  pressure: SessionPressureProjection;
  stats: SessionStatsProjection;
}

const DEFAULT_READ_WINDOW_MAX = 50;

function toEpoch(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function validateRange(
  name: string,
  range: SessionResultRange
): SessionResultRange {
  if (range.from !== undefined && !Number.isFinite(range.from)) {
    throw invalidFilter(`${name} filter from must be finite`);
  }
  if (range.to !== undefined && !Number.isFinite(range.to)) {
    throw invalidFilter(`${name} filter to must be finite`);
  }
  if (
    range.from !== undefined &&
    range.to !== undefined &&
    range.from > range.to
  ) {
    throw invalidFilter(`${name} filter from must be less than or equal to to`);
  }
  return range;
}

function matchesRange(value: number, range: SessionResultRange): boolean {
  return (
    (range.from === undefined || value >= range.from) &&
    (range.to === undefined || value <= range.to)
  );
}

function invalidFilter(detail: string): HarnessError {
  return new HarnessError(
    `session ${detail}`,
    "SessionQueryError",
    400
  );
}

/**
 * @description Compile a literal case-insensitive, whitespace-flexible text match
 * @summary The caller text is data, never a regular expression: every
 * metacharacter is escaped before whitespace is widened to `\s+`.
 * @param {string} text - caller-provided literal text.
 * @return {RegExp} a Unicode-aware safe matcher.
 * @function compileSessionTextFilter
 * @category Session
 */
export function compileSessionTextFilter(text: string): RegExp {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (trimmed.length === 0) {
    throw invalidFilter("text filter must contain non-whitespace text");
  }
  const pattern = trimmed
    .split(/\s+/u)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
    .join("\\s+");
  return new RegExp(pattern, "iu");
}

function contentText(content: LlmContent | undefined): string {
  if (content === undefined || content === null) return "";
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string") {
      parts.push(block.text);
    } else if (block.type === "tool-call") {
      if (typeof block.name === "string") parts.push(block.name);
      const args = stringifyValue(block.arguments);
      if (args.length > 0) parts.push(args);
    }
  }
  return parts.join("\n");
}

function stringifyValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

function joinText(parts: readonly string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n");
}

function turnIdOf(payload: Record<string, any>): string | undefined {
  if (typeof payload.turnId === "string" && payload.turnId.length > 0) {
    return payload.turnId;
  }
  if (typeof payload.turn === "string" && payload.turn.length > 0) {
    return payload.turn;
  }
  if (typeof payload.turn === "number" && Number.isFinite(payload.turn)) {
    return String(payload.turn);
  }
  return undefined;
}

function stepIdOf(
  payload: Record<string, any>,
  turnId?: string
): string | undefined {
  if (typeof payload.stepId === "string" && payload.stepId.length > 0) {
    return payload.stepId;
  }
  if (typeof payload.step === "number" && Number.isFinite(payload.step)) {
    const resolvedTurn = turnId ?? turnIdOf(payload) ?? "";
    return `${resolvedTurn}:${payload.step}`;
  }
  return undefined;
}

function callIdOf(payload: Record<string, any>): string | undefined {
  const call = payload.call as Record<string, any> | undefined;
  if (call && typeof call.id === "string" && call.id.length > 0) {
    return call.id;
  }
  if (typeof payload.callId === "string" && payload.callId.length > 0) {
    return payload.callId;
  }
  return undefined;
}

function callNameOf(payload: Record<string, any>): string | undefined {
  const call = payload.call as Record<string, any> | undefined;
  if (call && typeof call.name === "string" && call.name.length > 0) {
    return call.name;
  }
  if (typeof payload.name === "string" && payload.name.length > 0) {
    return payload.name;
  }
  return undefined;
}

/**
 * @description Extract searchable semantic text from one session event
 * @summary Mirrors the upstream first-party extraction: message text, tool
 * names/arguments, tool result text and error identity, and the persisted
 * title. Structural envelopes and reasoning blocks contribute nothing.
 * @param {SessionEvent} event - the event to inspect.
 * @return {string} newline-joined semantic text, or an empty string.
 * @function extractSessionEventText
 * @category Session
 */
export function extractSessionEventText(event: SessionEvent): string {
  const payload = (event.payload ?? {}) as Record<string, any>;
  switch (event.type) {
    case "user/message":
      return contentText(payload.content as LlmContent | undefined);
    case "assistant/message": {
      const message = payload.message as Record<string, any> | undefined;
      return contentText(message?.content as LlmContent | undefined);
    }
    case "tool/call":
      return joinText([
        callNameOf(payload) ?? "",
        stringifyValue(
          (payload.call as Record<string, any> | undefined)?.arguments ??
            (payload.call as Record<string, any> | undefined)?.args ??
            payload.arguments
        ),
      ]);
    case "tool/result": {
      const message = payload.message as Record<string, any> | undefined;
      const error =
        (payload.error as Record<string, any> | undefined) ??
        ((payload.result as Record<string, any> | undefined)?.error as
          | Record<string, any>
          | undefined);
      return joinText([
        contentText(message?.content as LlmContent | undefined),
        typeof error?.name === "string" ? error.name : "",
        typeof error?.code === "string" ? error.code : "",
        stringifyValue(error?.message),
      ]);
    }
    case "session/title":
      return typeof payload.title === "string" ? payload.title : "";
    case "turn/end":
      return joinText([reasonText(payload.reason)]);
    default:
      return "";
  }
}

function reasonText(reason: unknown): string {
  if (!reason || typeof reason !== "object") return "";
  const record = reason as Record<string, any>;
  if (typeof record.kind !== "string") return "";
  if (record.kind === "error") {
    const error = record.error as Record<string, any> | undefined;
    return joinText(["error", stringifyValue(error?.message)]);
  }
  return record.kind;
}

function surfaceOf(event: SessionEvent): SessionEventSurface {
  const payload = (event.payload ?? {}) as Record<string, any>;
  if (payload.shadowed === true || payload.superseded === true) {
    return "shadowed";
  }
  return deriveMessageFromEvent(event) ? "current" : "log-only";
}

/**
 * @description Project raw events into lightweight trace records
 * @param {string} sessionId - owner of the log.
 * @param {SessionEvent[]} events - contiguous raw events.
 * @return {SessionEventRecord[]} one record per event, in input order.
 * @function buildSessionEventRecords
 * @category Session
 */
export function buildSessionEventRecords(
  sessionId: string,
  events: readonly SessionEvent[]
): SessionEventRecord[] {
  return events.map((event) => ({
    sessionId,
    seq: event.seq,
    type: event.type,
    time: event.ts,
    surface: surfaceOf(event),
  }));
}

/**
 * @description Build searchable documents for one complete event log
 * @param {string} sessionId - owner of the log.
 * @param {SessionEvent[]} events - contiguous raw events.
 * @return {SessionEventSearchDocument[]} documents with non-empty text.
 * @function buildSessionEventSearchDocuments
 * @category Session
 */
export function buildSessionEventSearchDocuments(
  sessionId: string,
  events: readonly SessionEvent[]
): SessionEventSearchDocument[] {
  const documents: SessionEventSearchDocument[] = [];
  for (const event of events) {
    const text = extractSessionEventText(event);
    if (text.length === 0) continue;
    documents.push({
      sessionId,
      seq: event.seq,
      type: event.type,
      time: event.ts,
      surface: surfaceOf(event),
      text,
    });
  }
  return documents;
}

/**
 * @description Apply ANDed logical-session filters while preserving input order
 * @param {SessionRecord[]} records - records to inspect.
 * @param {SessionResultFilter[]} filters - clauses whose list values are ORed.
 * @return {SessionRecord[]} records accepted by every clause.
 * @function filterSessionRecords
 * @category Session
 */
export function filterSessionRecords(
  records: readonly SessionRecord[],
  filters: readonly SessionResultFilter[] = []
): SessionRecord[] {
  if (!Array.isArray(filters)) {
    throw invalidFilter("filters must be an array");
  }
  const predicates = filters.map(sessionPredicate);
  return records.filter((record) =>
    predicates.every((predicate) => predicate(record))
  );
}

/**
 * @description Apply ANDed event filters to semantic documents
 * @param {SessionEventSearchDocument[]} documents - documents to inspect.
 * @param {SessionEventResultFilter[]} filters - metadata and text clauses.
 * @return {SessionEventSearchDocument[]} accepted documents, in input order.
 * @function filterSessionEventDocuments
 * @category Session
 */
export function filterSessionEventDocuments(
  documents: readonly SessionEventSearchDocument[],
  filters: readonly SessionEventResultFilter[] = []
): SessionEventSearchDocument[] {
  if (!Array.isArray(filters)) {
    throw invalidFilter("filters must be an array");
  }
  const predicates = filters.map(eventPredicate);
  return documents.filter((document) =>
    predicates.every((predicate) => predicate(document))
  );
}

function sessionPredicate(
  filter: SessionResultFilter
): (record: SessionRecord) => boolean {
  switch (filter.kind) {
    case "id":
      assertStringValues("id", filter.values);
      return (record) => filter.values.includes(record.sessionId);
    case "status":
      assertStringValues("status", filter.values);
      return (record) => filter.values.includes(record.status);
    case "model":
      assertStringValues("model", filter.values);
      return (record) => filter.values.includes(record.model);
    case "created-at": {
      const range = validateRange("created-at", filter);
      return (record) => matchesRange(record.createdAt, range);
    }
    case "title": {
      const pattern = compileSessionTextFilter(filter.text);
      return (record) => pattern.test(record.title);
    }
    default:
      return unknownFilter(filter);
  }
}

function eventPredicate(
  filter: SessionEventResultFilter
): (document: SessionEventSearchDocument) => boolean {
  switch (filter.kind) {
    case "seq": {
      const range = validateRange("seq", filter);
      return (document) => matchesRange(document.seq, range);
    }
    case "time": {
      const range = validateRange("time", filter);
      return (document) => matchesRange(document.time, range);
    }
    case "type":
      assertStringValues("type", filter.values);
      return (document) => filter.values.includes(document.type);
    case "surface":
      assertStringValues("surface", filter.values);
      return (document) => filter.values.includes(document.surface);
    case "text": {
      const pattern = compileSessionTextFilter(filter.text);
      return (document) => pattern.test(document.text);
    }
    default:
      return unknownFilter(filter);
  }
}

function assertStringValues(name: string, values: readonly unknown[]): void {
  if (!Array.isArray(values) || values.some((value) => typeof value !== "string")) {
    throw invalidFilter(`${name} filter values must be an array of strings`);
  }
}

function unknownFilter(filter: never): never {
  const kind = (filter as { kind?: unknown }).kind;
  throw invalidFilter(
    `filter has unknown kind ${typeof kind === "string" ? `"${kind}"` : "(missing)"}`
  );
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
}

/**
 * @description Bounded in-memory token index for session event text
 * @summary Maps a session to token -> event seqs. It is a pure cache: it can be
 * rebuilt from the log at any time and never is the source of truth. Events
 * are append-only, so adding a document is the only mutation needed to keep a
 * built index consistent.
 * @class SessionSearchIndex
 * @category Session
 */
class SessionSearchIndex {
  private readonly byToken = new Map<string, Map<string, Set<number>>>();
  private readonly bySeq = new Map<string, Map<number, string[]>>();

  rebuild(
    sessionId: string,
    documents: readonly SessionEventSearchDocument[]
  ): void {
    this.clearSession(sessionId);
    for (const document of documents) this.add(document);
  }

  add(document: SessionEventSearchDocument): void {
    const tokens = tokenize(document.text);
    if (tokens.length === 0) return;
    const unique = [...new Set(tokens)];
    let tokenMap = this.byToken.get(document.sessionId);
    if (!tokenMap) {
      tokenMap = new Map();
      this.byToken.set(document.sessionId, tokenMap);
    }
    for (const token of unique) {
      let seqs = tokenMap.get(token);
      if (!seqs) {
        seqs = new Set();
        tokenMap.set(token, seqs);
      }
      seqs.add(document.seq);
    }
    let seqMap = this.bySeq.get(document.sessionId);
    if (!seqMap) {
      seqMap = new Map();
      this.bySeq.set(document.sessionId, seqMap);
    }
    seqMap.set(document.seq, unique);
  }

  query(sessionId: string, query: string): Set<number> {
    const tokens = tokenize(query);
    if (tokens.length === 0) return new Set();
    const tokenMap = this.byToken.get(sessionId);
    if (!tokenMap) return new Set();
    let matched: Set<number> | undefined;
    for (const token of tokens) {
      const seqs = tokenMap.get(token);
      if (!seqs || seqs.size === 0) return new Set();
      if (matched === undefined) {
        matched = new Set(seqs);
      } else {
        matched = new Set([...matched].filter((seq) => seqs.has(seq)));
      }
      if (matched.size === 0) return matched;
    }
    return matched ?? new Set();
  }

  tokensOf(sessionId: string, seq: number): string[] {
    return [...(this.bySeq.get(sessionId)?.get(seq) ?? [])];
  }

  clearSession(sessionId: string): void {
    this.byToken.delete(sessionId);
    this.bySeq.delete(sessionId);
  }

  clear(): void {
    this.byToken.clear();
    this.bySeq.clear();
  }
}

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

function asSeqList(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is number =>
      typeof entry === "number" && Number.isSafeInteger(entry) && entry >= 0
  );
}

function toEventRecord(event: SessionEvent): SessionEventRecord {
  return {
    sessionId: event.sessionId,
    seq: event.seq,
    type: event.type,
    time: event.ts,
    surface: surfaceOf(event),
  };
}

function latestStep(turn: SessionTurnTrace): SessionStepTrace | undefined {
  return turn.steps[turn.steps.length - 1];
}

function collectOrphanSteps(events: readonly SessionEvent[]): SessionStepTrace[] {
  const steps: SessionStepTrace[] = [];
  let current: SessionStepTrace | undefined;
  for (const event of events) {
    const payload = (event.payload ?? {}) as Record<string, any>;
    if (event.type === "step/start") {
      current = {
        ...(stepIdOf(payload, turnIdOf(payload))
          ? { stepId: stepIdOf(payload, turnIdOf(payload)) }
          : {}),
        startSeq: event.seq,
        toolCalls: [],
      };
      steps.push(current);
    } else if (event.type === "step/end" && current) {
      current.endSeq = event.seq;
      current = undefined;
    } else if (event.type === "tool/call" && current) {
      const callId = callIdOf(payload);
      if (callId) {
        current.toolCalls.push({
          callId,
          ...(callNameOf(payload) ? { name: callNameOf(payload) } : {}),
          callSeq: event.seq,
        });
      }
    }
  }
  return steps;
}

function countTokenHits(
  index: SessionSearchIndex,
  sessionId: string,
  document: SessionEventSearchDocument,
  queryTokens: readonly string[]
): number {
  const documentTokens = new Set(index.tokensOf(sessionId, document.seq));
  let hits = 0;
  for (const token of queryTokens) {
    if (documentTokens.has(token)) hits += 1;
  }
  return hits;
}

/**
 * @description One logical-session predicate
 * @summary A filter array is ANDed; `values` within one clause are ORed.
 * `title` performs a literal, case-insensitive, whitespace-flexible scan.
 * @typedef {Object} SessionResultFilter
 * @property {string} kind - clause discriminator (`id`, `status`, `model`, `created-at`, `title`).
 * @property {Array} [values] - ORed values for list clauses.
 * @property {number} [from] - inclusive lower bound for `created-at` clauses.
 * @property {number} [to] - inclusive upper bound for `created-at` clauses.
 * @property {string} [text] - literal scan text for `title` clauses.
 * @category Session
 */

/**
 * @description One event predicate
 * @summary A filter array is ANDed; list-valued clauses are ORed. `text` is a
 * literal case-insensitive scan of extracted semantic text.
 * @typedef {Object} SessionEventResultFilter
 * @property {string} kind - clause discriminator (`seq`, `time`, `type`, `surface`, `text`).
 * @property {Array} [values] - ORed values for list clauses.
 * @property {number} [from] - inclusive lower bound for range clauses.
 * @property {number} [to] - inclusive upper bound for range clauses.
 * @property {string} [text] - literal scan text for the `text` clause.
 * @category Session
 */
