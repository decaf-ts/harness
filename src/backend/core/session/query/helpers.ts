import { HarnessError } from "../../../../shared/errors";
import {
  deriveMessageFromEvent,
  type LlmContent,
  type SessionEvent,
} from "../../../../shared/session/models";
import type {
  SessionEventRecord,
  SessionEventSearchDocument,
  SessionRecord,
  SessionResultRange,
  SessionStepTrace,
  SessionTurnTrace,
} from "./interfaces";
import type {
  SessionEventResultFilter,
  SessionEventSurface,
  SessionResultFilter,
} from "./types";

export function toEpoch(value: unknown): number {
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

export function turnIdOf(payload: Record<string, any>): string | undefined {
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

export function stepIdOf(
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

export function callIdOf(payload: Record<string, any>): string | undefined {
  const call = payload.call as Record<string, any> | undefined;
  if (call && typeof call.id === "string" && call.id.length > 0) {
    return call.id;
  }
  if (typeof payload.callId === "string" && payload.callId.length > 0) {
    return payload.callId;
  }
  return undefined;
}

export function callNameOf(payload: Record<string, any>): string | undefined {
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

export function asSeqList(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is number =>
      typeof entry === "number" && Number.isSafeInteger(entry) && entry >= 0
  );
}

export function toEventRecord(event: SessionEvent): SessionEventRecord {
  return {
    sessionId: event.sessionId,
    seq: event.seq,
    type: event.type,
    time: event.ts,
    surface: surfaceOf(event),
  };
}

export function latestStep(turn: SessionTurnTrace): SessionStepTrace | undefined {
  return turn.steps[turn.steps.length - 1];
}

export function collectOrphanSteps(events: readonly SessionEvent[]): SessionStepTrace[] {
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
