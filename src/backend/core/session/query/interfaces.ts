import type { Session, SessionEvent, SessionStatus } from "../../../../shared/session/models";
import type { SessionLogService } from "../SessionLogService";
import type { SessionTitleSource } from "../titles";
import type {
  SessionPressureProjection,
  SessionStatsProjection,
  TokenMeasurement,
} from "../../../../shared/session/projections/interfaces";
import type { EventBus } from "../../events/EventBus";
import type {
  SessionEventResultFilter,
  SessionEventSurface,
} from "./types";

/**
 * @description Inclusive numeric interval used by time and sequence filters
 * @interface SessionResultRange
 * @category Session
 */
export interface SessionResultRange {
  from?: number;
  to?: number;
}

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
