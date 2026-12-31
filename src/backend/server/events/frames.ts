import "reflect-metadata";
import type { MessageEvent } from "@nestjs/common";
import { SESSION_EVENT_CHANNEL } from "../../core/events/EventBus";
import { PLUGIN_CATALOG_CHANNEL } from "../../plugins/contributions/ContributionRegistry";
import { WORKFLOW_RUN_CHANNEL } from "../../core/workflow/events";
import {
  withoutProviderReplay,
  type SessionEvent,
} from "../../../shared/session/models";
import type { SessionPartialText } from "../../../shared/session/info";
import { HarnessError } from "../../../shared/errors";

/**
 * @description Live agent-side event channels republished over SSE
 * @summary Mirrors the channels the agent loop and tool pipeline dispatch. The
 * SSE bridge merges them with `session/event` so a browser can follow a turn
 * without polling the durable log. This is the single typed source of the
 * channel vocabulary; the bridge and the typed frame classifier both read it.
 * @const HARNESS_AGENT_EVENT_CHANNELS
 * @category Server
 */
export const HARNESS_AGENT_EVENT_CHANNELS = [
  "agent/created",
  "agent/pre-step",
  "agent/request",
  "agent/turn-stopping",
  "turn/start",
  "turn/end",
  "step/start",
  "step/end",
  "user/message",
  "system/message",
  "assistant/message",
  "tool/call",
  "tool/result",
  "llm/stream",
  "approval/requested",
  "approval/resolved",
] as const;

/**
 * @description One agent-side live channel name
 * @typedef HarnessAgentEventChannel
 * @category Server
 */
export type HarnessAgentEventChannel =
  (typeof HARNESS_AGENT_EVENT_CHANNELS)[number];

/**
 * @description Live workflow channels republished over SSE
 * @summary The workflow engine dispatches every lifecycle event on
 * `workflow/run`; the bridge merges it with the session/agent channels so a
 * browser can render a live run. This is the single typed source of that
 * channel vocabulary.
 * @const HARNESS_WORKFLOW_EVENT_CHANNELS
 * @category Server
 */
export const HARNESS_WORKFLOW_EVENT_CHANNELS = [WORKFLOW_RUN_CHANNEL] as const;

/**
 * @description One live workflow channel name
 * @typedef HarnessWorkflowEventChannel
 * @category Server
 */
export type HarnessWorkflowEventChannel =
  (typeof HARNESS_WORKFLOW_EVENT_CHANNELS)[number];

/**
 * @description Durable `session/event` frame
 * @summary Carries the persisted event verbatim. Its `seq` is the reconnect
 * cursor: an SSE `id` of `${sessionId}:${seq}` lets a reconnecting client send
 * `Last-Event-ID` and resume without duplication or loss.
 * @interface SessionEventSseFrame
 * @category Server
 */
export interface SessionEventSseFrame {
  readonly kind: "session";
  readonly channel: typeof SESSION_EVENT_CHANNEL;
  readonly sessionId: string;
  readonly seq: number;
  readonly data: SessionEvent;
}

/**
 * @description One live agent-channel frame
 * @summary Not durable, so it carries no cursor; a reconnect recovers the
 * corresponding durable `session/event` frames instead.
 * @interface AgentEventSseFrame
 * @category Server
 */
export interface AgentEventSseFrame {
  readonly kind: "agent";
  readonly channel: HarnessAgentEventChannel;
  readonly sessionId?: string;
  readonly seq?: number;
  readonly data: Record<string, any>;
}

/**
 * @description One live workflow-run frame
 * @summary Carries a workflow lifecycle event (`workflow/run-start`,
 * `workflow/block-start`, `workflow/block-retry`, `workflow/block-end`,
 * `workflow/chunk`, `workflow/log`, `workflow/gate`, `workflow/notify`,
 * `workflow/cancel`, `workflow/run-end`).
 * The `runId`/`seq` pair is the replay cursor for a single run's event log.
 * @interface WorkflowEventSseFrame
 * @category Server
 */
export interface WorkflowEventSseFrame {
  readonly kind: "workflow";
  readonly channel: HarnessWorkflowEventChannel;
  readonly runId?: string;
  readonly sessionId?: string;
  readonly seq?: number;
  readonly data: Record<string, any>;
}

/**
 * @description One plugin catalog frame
 * @interface CatalogSseFrame
 * @category Server
 */
export interface CatalogSseFrame {
  readonly kind: "catalog";
  readonly channel: typeof PLUGIN_CATALOG_CHANNEL;
  readonly sessionId?: string;
  readonly data: Record<string, any>;
}

/**
 * @description A typed harness SSE frame before it is serialized
 * @summary Discriminated by `kind`, so a consumer (and the server itself) can
 * tell a durable session event from a live agent frame, a live workflow-run
 * frame, or a catalog frame without inspecting the payload shape.
 * @typedef HarnessSseFrame
 * @category Server
 */
export type HarnessSseFrame =
  | SessionEventSseFrame
  | AgentEventSseFrame
  | WorkflowEventSseFrame
  | CatalogSseFrame;

/**
 * @description Backwards-compatible alias for the typed harness frame
 * @typedef SseFrame
 * @category Server
 */
export type SseFrame = HarnessSseFrame;

/**
 * @description Extract the session id carried by a live frame payload
 * @param {Record<string, any>} data - the frame payload.
 * @return {string | undefined} the session id if present.
 * @function sessionIdOf
 * @category Server
 */
export function sessionIdOf(
  data: Record<string, any> | undefined
): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  if (typeof data.sessionId === "string") return data.sessionId;
  if (typeof data.event?.sessionId === "string") return data.event.sessionId;
  if (typeof data.message?.sessionId === "string") {
    return data.message.sessionId;
  }
  return undefined;
}

/**
 * @description Extract the durable sequence carried by a live frame payload
 * @summary Only durable session events carry a `seq`; agent frames generally do
 * not. A reconnecting stream uses this to deduplicate live frames against the
 * replayed durable history.
 * @param {Record<string, any>} data - the frame payload.
 * @return {number | undefined} the sequence if present and finite.
 * @function seqOf
 * @category Server
 */
export function seqOf(
  data: Record<string, any> | undefined
): number | undefined {
  if (!data || typeof data !== "object") return undefined;
  const candidates = [data.seq, data.event?.seq];
  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * @description Build a typed frame for one durable session event
 * @param {SessionEvent} event - the persisted event.
 * @return {SessionEventSseFrame} the typed frame.
 * @function sessionEventFrame
 * @category Server
 */
export function sessionEventFrame(event: SessionEvent): SessionEventSseFrame {
  return {
    kind: "session",
    channel: SESSION_EVENT_CHANNEL,
    sessionId: event.sessionId,
    seq: event.seq,
    data: event,
  };
}

/**
 * @description Classify a live channel payload into a typed frame
 * @summary The bridge merges several hot channels; this is the one place that
 * decides the frame's discriminant. A `workflow/run` payload becomes a
 * `workflow` frame carrying its `runId` and replay `seq`. Unknown plugin
 * channels are treated as agent-style frames so an extension can stream without
 * a core change.
 * @param {string} channel - the event channel name.
 * @param {Record<string, any>} data - the dispatched payload.
 * @return {HarnessSseFrame} the typed frame.
 * @function liveFrame
 * @category Server
 */
export function liveFrame(
  channel: string,
  data: Record<string, any>
): HarnessSseFrame {
  const sessionId = sessionIdOf(data);
  const seq = seqOf(data);
  if (channel === SESSION_EVENT_CHANNEL) {
    return {
      kind: "session",
      channel: SESSION_EVENT_CHANNEL,
      sessionId: sessionId ?? (data?.sessionId as string) ?? "",
      seq: seq ?? 0,
      data: data as SessionEvent,
    };
  }
  if (channel === PLUGIN_CATALOG_CHANNEL) {
    return { kind: "catalog", channel: PLUGIN_CATALOG_CHANNEL, data };
  }
  if (channel === WORKFLOW_RUN_CHANNEL) {
    return {
      kind: "workflow",
      channel: WORKFLOW_RUN_CHANNEL,
      ...(typeof data?.runId === "string" ? { runId: data.runId } : {}),
      seq,
      data,
    };
  }
  const sent = withoutProviderReplay(data);
  const frameData =
    sent && typeof sent === "object" && typeof sent["ts"] !== "number"
      ? { ...sent, ts: Date.now() }
      : sent;
  return {
    kind: "agent",
    channel: channel as HarnessAgentEventChannel,
    sessionId,
    seq,
    data: frameData,
  };
}

/**
 * @description The stable SSE `id` for a frame
 * @summary Durable session frames use `${sessionId}:${seq}` and workflow-run
 * frames use `${runId}:${seq}`, so a client can resume with `Last-Event-ID`;
 * other non-durable frames use a channel-scoped id.
 * @param {HarnessSseFrame} frame - the frame.
 * @return {string} the SSE id.
 * @function frameId
 * @category Server
 */
export function frameId(frame: HarnessSseFrame): string {
  if (frame.kind === "session") return `${frame.sessionId}:${frame.seq}`;
  if (frame.kind === "workflow") {
    if (frame.runId && typeof frame.seq === "number") {
      return `${frame.runId}:${frame.seq}`;
    }
    const data = frame.data ?? {};
    const local = data.seq ?? data.id ?? Date.now();
    return `${frame.channel}:${local}`;
  }
  const data = frame.data ?? {};
  const local = data.id ?? data.turnId ?? data.rev ?? Date.now();
  return `${frame.channel}:${local}`;
}

/**
 * @description Serialize a typed frame into a Nest SSE message
 * @param {HarnessSseFrame} frame - the typed frame.
 * @return {MessageEvent} the `{ id, type, data }` message.
 * @function toMessageEvent
 * @category Server
 */
export function toMessageEvent(frame: HarnessSseFrame): MessageEvent {
  return { id: frameId(frame), type: frame.channel, data: frame.data };
}

/**
 * @description One chronological page of a session's durable history
 * @summary The cold-read/reconnect contract: `records` is ordered by ascending
 * `seq`, `cursor` is the inclusive last delivered sequence (or the request's
 * lower bound when the page is empty), and `hasMore` reports whether further
 * records remain after this page.
 * @interface SessionHistoryPage
 * @category Server
 */
export interface SessionHistoryPage {
  readonly sessionId: string;
  readonly records: SessionEvent[];
  readonly hasMore: boolean;
  readonly cursor: number;
  /** The text written so far by the running step, only on the last page while it writes. */
  readonly partial?: SessionPartialText;
}

/**
 * @description Parse a history lower-bound cursor
 * @summary Accepts `-1` (from the beginning) or a non-negative integer. An
 * absent value means "from the beginning".
 * @param {string | number} [value] - the raw `after` value.
 * @return {number} the validated lower bound.
 * @throws {HarnessError} 400 when the value is malformed.
 * @function parseAfter
 * @category Server
 */
export function parseAfter(value?: string | number): number {
  if (value === undefined || value === null || value === "") return -1;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < -1) {
    throw new HarnessError(
      `Invalid history cursor "${String(value)}"; expected an integer >= -1`,
      "ValidationError",
      400
    );
  }
  return parsed;
}

/**
 * @description Parse and bound a page size
 * @param {string | number} [value] - the raw `limit` value.
 * @return {number} the validated page size (1..1000, default 100).
 * @throws {HarnessError} 400 when the value is malformed.
 * @function parseLimit
 * @category Server
 */
export function parseLimit(value?: string | number): number {
  if (value === undefined || value === null || value === "") return 100;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new HarnessError(
      `Invalid history limit "${String(value)}"; expected a positive integer`,
      "ValidationError",
      400
    );
  }
  return Math.min(parsed, 1000);
}

/**
 * @description Resolve a reconnect cursor from a query value or `Last-Event-ID`
 * @summary The explicit `after` query wins. A `Last-Event-ID` of the form
 * `${sessionId}:${seq}` (or a bare integer) is accepted as the fallback. An
 * absent cursor means "from the beginning", so a cold client can replay the
 * durable log and then follow live.
 * @param {string | number} [after] - the explicit query cursor.
 * @param {string} [lastEventId] - the SSE `Last-Event-ID` header.
 * @return {number} the resolved lower bound, or `-1` for the beginning.
 * @function resolveCursor
 * @category Server
 */
export function resolveCursor(
  after?: string | number,
  lastEventId?: string
): number {
  if (after !== undefined && after !== null && after !== "") {
    return parseAfter(after);
  }
  if (typeof lastEventId === "string" && lastEventId.trim().length > 0) {
    const match = /(-?\d+)\s*$/.exec(lastEventId.trim());
    if (match) return parseAfter(match[1]);
  }
  return -1;
}

/**
 * @description Build a cold-read page from a session's full durable history
 * @summary Filters to sequences strictly greater than `after`, orders
 * ascending, and cuts the first `limit` records. Kept pure so the controller
 * and a unit test share one implementation.
 * @param {string} sessionId - the owning session.
 * @param {SessionEvent[]} events - the full (or pre-filtered) history.
 * @param {string | number} [after] - the exclusive lower bound.
 * @param {string | number} [limit] - the page size.
 * @return {SessionHistoryPage} the page.
 * @function buildHistoryPage
 * @category Server
 */
export function buildHistoryPage(
  sessionId: string,
  events: readonly SessionEvent[],
  after?: string | number,
  limit?: string | number
): SessionHistoryPage {
  const afterSeq = parseAfter(after);
  const pageSize = parseLimit(limit);
  const ordered = events
    .filter((event) => event.seq > afterSeq)
    .sort((left, right) => left.seq - right.seq);
  const records = ordered.slice(0, pageSize);
  const cursor = records.length
    ? records[records.length - 1].seq
    : afterSeq;
  return {
    sessionId,
    records,
    hasMore: ordered.length > records.length,
    cursor,
  };
}

/**
 * @description Add the text a running step wrote so far to the last page of a session's history
 * @summary Omitted unless the page is the last one (`hasMore` false), something was written, the
 * step's `step/start` is not after the last event read, and the log read holds no
 * `assistant/message` of that step. Without those the page would show the text of a step twice,
 * or before its start.
 * @param {SessionHistoryPage} page - the page built from the log read.
 * @param {readonly SessionEvent[]} events - the whole log read, in ascending `seq`.
 * @param {SessionPartialText | undefined} partial - the partial text of the conversation now.
 * @return {SessionHistoryPage} the page, with `partial` when it belongs to it.
 * @function attachPartial
 * @category Server
 */
export function attachPartial(
  page: SessionHistoryPage,
  events: readonly SessionEvent[],
  partial: SessionPartialText | undefined
): SessionHistoryPage {
  if (!partial || page.hasMore) return page;
  if (!partial.blocks.some((block) => block.text.length > 0)) return page;
  const lastSeq = events.length ? events[events.length - 1].seq : -1;
  if (partial.startSeq > lastSeq) return page;
  const answered = events.some(
    (event) =>
      event.type === "assistant/message" &&
      (event.payload as { stepId?: unknown } | undefined)?.stepId ===
        partial.stepId
  );
  return answered ? page : { ...page, partial };
}
