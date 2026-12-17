import type { DswSessionStatus } from "@decaf-ts/for-angular/agent";
import type { SessionEvent } from "@decaf-ts/harness/shared";
import {
  projectSessionStats,
  type SessionStatsProjection,
} from "@decaf-ts/harness/shared";

/**
 * @description One durable session event as consumed by the panel
 * @summary Structural subset of {@link HarnessSessionEvent} so the pure
 * projection stays importable from a unit test without the Angular REST client
 * or a DOM. Payload shapes mirror the harness agent loop's append vocabulary.
 * @interface HarnessTrajectoryEvent
 * @category Client
 */
export interface HarnessTrajectoryEvent {
  readonly id?: string;
  readonly sessionId?: string;
  readonly seq: number;
  readonly type: string;
  readonly payload?: Record<string, any>;
  readonly ts: number;
}

/**
 * @description Visual family of a trajectory row
 * @typedef HarnessTrajectoryKind
 * @category Client
 */
export type HarnessTrajectoryKind =
  | "turn"
  | "step"
  | "user"
  | "assistant"
  | "tool"
  | "system"
  | "other";

/**
 * @description Lifecycle state of one trajectory row
 * @typedef HarnessTrajectoryRowStatus
 * @category Client
 */
export type HarnessTrajectoryRowStatus =
  | "running"
  | "done"
  | "error"
  | "cancelled";

/**
 * @description One rendered trajectory row
 * @summary `title` carries event data only (turn id, tool name, or message
 * snippet); the template supplies the localized kind label. Durations accrue
 * only when both lifecycle boundaries are present, so an in-flight record never
 * invents elapsed time.
 * @interface HarnessTrajectoryRow
 * @category Client
 */
export interface HarnessTrajectoryRow {
  readonly key: string;
  readonly seq: number;
  readonly kind: HarnessTrajectoryKind;
  readonly eventType: string;
  readonly title: string;
  readonly detail?: string;
  readonly ts: number;
  readonly durationMs?: number;
  readonly status?: HarnessTrajectoryRowStatus;
}

/** Height in pixels of one virtualized trajectory row. */
export const TRAJECTORY_ROW_HEIGHT = 34;

const SNIPPET_LENGTH = 120;

function asRecord(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : undefined;
}

function snippet(value: string, limit = SNIPPET_LENGTH): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit - 1)}…`;
}

/** Extract plain text from a string or provider content-block array. */
export function textOfContent(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    const record = asRecord(block);
    if (!record) continue;
    if (typeof record["text"] === "string") parts.push(record["text"]);
    else if (typeof record["content"] === "string") parts.push(record["content"]);
  }
  return parts.join(" ").trim();
}

function turnIdOf(payload: Record<string, any> | undefined): string {
  const value = payload?.["turnId"] ?? payload?.["turn"];
  return value === undefined || value === null ? "" : String(value);
}

function stepIdOf(payload: Record<string, any> | undefined): string | undefined {
  if (typeof payload?.["stepId"] === "string" && payload["stepId"].length > 0) {
    return payload["stepId"];
  }
  if (typeof payload?.["step"] === "number" && Number.isFinite(payload["step"])) {
    const turnId = turnIdOf(payload);
    return `${turnId}:${payload["step"]}`;
  }
  return undefined;
}

function callIdOf(payload: Record<string, any> | undefined): string | undefined {
  const call = asRecord(payload?.["call"]);
  if (call && typeof call["id"] === "string" && call["id"].length > 0) {
    return call["id"];
  }
  if (typeof payload?.["callId"] === "string" && payload["callId"].length > 0) {
    return payload["callId"];
  }
  return undefined;
}

function toolNameOf(payload: Record<string, any> | undefined): string {
  const call = asRecord(payload?.["call"]);
  if (call && typeof call["name"] === "string") return call["name"];
  const result = asRecord(payload?.["result"]);
  if (result && typeof result["name"] === "string") return result["name"];
  return "tool";
}

function finiteDelta(start: number | undefined, end: number): number | undefined {
  if (start === undefined) return undefined;
  const delta = end - start;
  return Number.isFinite(delta) && delta >= 0 ? delta : undefined;
}

/**
 * @description Project a durable log into a turn-aware trajectory ledger
 * @summary Sorts events by sequence and emits one row per lifecycle event:
 * turn and step boundaries, user/assistant messages, tool calls and results.
 * Open step and tool-call start times are tracked so a closing event carries a
 * real duration; unresolved boundaries stay untimed. Pure and side-effect free
 * so the virtualization window and row content are unit-testable.
 * @param {HarnessTrajectoryEvent[]} events - durable session events.
 * @return {HarnessTrajectoryRow[]} rows in log order.
 * @function projectTrajectoryRows
 * @category Client
 */
export function projectTrajectoryRows(
  events: readonly HarnessTrajectoryEvent[],
): HarnessTrajectoryRow[] {
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  const openSteps = new Map<string, number>();
  const pendingCalls = new Map<string, number>();
  const rows: HarnessTrajectoryRow[] = [];

  for (const event of ordered) {
    const payload = asRecord(event.payload) ?? {};
    const ts = Number.isFinite(event.ts) ? event.ts : 0;
    const key = `${event.seq}:${event.type}`;
    const base = { key, seq: event.seq, eventType: event.type, ts };

    switch (event.type) {
      case "turn/start":
        rows.push({
          ...base,
          kind: "turn",
          title: turnIdOf(payload),
          status: "running",
        });
        break;
      case "turn/end":
        rows.push({
          ...base,
          kind: "turn",
          title: turnIdOf(payload),
          status: payload["status"] === "cancelled" ? "cancelled" : "done",
        });
        break;
      case "step/start": {
        const stepId = stepIdOf(payload);
        if (stepId) openSteps.set(stepId, ts);
        rows.push({
          ...base,
          kind: "step",
          title:
            typeof payload["step"] === "number" ? String(payload["step"] + 1) : "",
          status: "running",
        });
        break;
      }
      case "step/end": {
        const stepId = stepIdOf(payload);
        const durationMs =
          stepId !== undefined ? finiteDelta(openSteps.get(stepId), ts) : undefined;
        if (stepId) openSteps.delete(stepId);
        rows.push({
          ...base,
          kind: "step",
          title:
            typeof payload["step"] === "number" ? String(payload["step"] + 1) : "",
          durationMs,
          status:
            payload["cancelled"] === true
              ? "cancelled"
              : payload["error"]
                ? "error"
                : "done",
        });
        break;
      }
      case "user/message":
        rows.push({
          ...base,
          kind: "user",
          title: snippet(textOfContent(payload["content"])),
          status: "done",
        });
        break;
      case "assistant/message": {
        const message = asRecord(payload["message"]) ?? payload;
        const stepId = stepIdOf(payload);
        const durationMs =
          stepId !== undefined ? finiteDelta(openSteps.get(stepId), ts) : undefined;
        rows.push({
          ...base,
          kind: "assistant",
          title: snippet(textOfContent(message["content"])),
          detail:
            typeof payload["finishReason"] === "string"
              ? payload["finishReason"]
              : undefined,
          durationMs,
          status: "done",
        });
        break;
      }
      case "system/message": {
        const message = asRecord(payload["message"]) ?? payload;
        rows.push({
          ...base,
          kind: "system",
          title: snippet(textOfContent(message["content"])),
          status: "done",
        });
        break;
      }
      case "tool/call": {
        const callId = callIdOf(payload);
        if (callId) pendingCalls.set(callId, ts);
        rows.push({
          ...base,
          kind: "tool",
          title: toolNameOf(payload),
          detail: typeof payload["arguments"] === "string" ? snippet(payload["arguments"]) : undefined,
          status: "running",
        });
        break;
      }
      case "tool/result": {
        const callId = callIdOf(payload);
        const durationMs =
          callId !== undefined ? finiteDelta(pendingCalls.get(callId), ts) : undefined;
        if (callId) pendingCalls.delete(callId);
        const result = asRecord(payload["result"]);
        rows.push({
          ...base,
          kind: "tool",
          title: toolNameOf(payload),
          detail: result ? snippet(textOfContent(result["content"])) : undefined,
          durationMs,
          status: result?.["isError"] === true ? "error" : "done",
        });
        break;
      }
      default:
        rows.push({
          ...base,
          kind: "other",
          title: event.type,
          status: "done",
        });
        break;
    }
  }

  return rows;
}

/**
 * @description Convert a durable event record into a core `SessionEvent`
 * @summary Assumes the identity the REST/SSE surface omits for live frames so
 * the core stats fold can consume the record unchanged.
 * @param {HarnessTrajectoryEvent} event - the durable event.
 * @param {string} sessionId - the owning session id.
 * @return {SessionEvent} a fold-compatible event.
 * @function toSessionEvent
 * @category Client
 */
export function toSessionEvent(
  event: HarnessTrajectoryEvent,
  sessionId: string,
): SessionEvent {
  return {
    id: event.id ?? `${sessionId}:${event.seq}`,
    sessionId: event.sessionId ?? sessionId,
    seq: event.seq,
    type: event.type,
    payload: event.payload ?? {},
    ts: event.ts,
  } as unknown as SessionEvent;
}

/**
 * @description Fold durable events into whole-session statistics
 * @summary Thin client projection over the shared core fold, so panel figures
 * match the server's `sessionStats` projection exactly.
 * @param {HarnessTrajectoryEvent[]} events - durable session events.
 * @param {string} sessionId - the owning session id.
 * @return {SessionStatsProjection} the folded statistics.
 * @function projectPanelStats
 * @category Client
 */
export function projectPanelStats(
  events: readonly HarnessTrajectoryEvent[],
  sessionId: string,
): SessionStatsProjection {
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  return projectSessionStats(
    ordered.map((event) => toSessionEvent(event, sessionId)),
    { sessionId },
  );
}

/**
 * @description Counters used to derive the current live session status
 * @interface SessionLiveCounts
 * @category Client
 */
export interface SessionLiveCounts {
  turns: number;
  turnsCompleted: number;
  steps: number;
  stepsCompleted: number;
}

/**
 * @description Derive the current session status from durable counts
 * @summary A turn or step that started without its closing event is running.
 * A live chat that is still streaming keeps the status running even before the
 * first durable frame lands. An empty log is idle; anything settled is done.
 * @param {SessionLiveCounts} counts - turn/step start and completion counters.
 * @param {boolean} [chatRunning] - whether the chat transport reports streaming.
 * @return {DswSessionStatus} the current status.
 * @function deriveLiveStatus
 * @category Client
 */
export function deriveLiveStatus(
  counts: SessionLiveCounts,
  chatRunning = false,
): DswSessionStatus {
  const open =
    counts.turns > counts.turnsCompleted || counts.steps > counts.stepsCompleted;
  if (chatRunning || open) return "running";
  if (counts.turns === 0 && counts.steps === 0) return "idle";
  return "done";
}

/**
 * @description Format a millisecond duration for the stats strip
 * @param {number} ms - duration in milliseconds.
 * @return {string} a short human-readable duration.
 * @function formatDuration
 * @category Client
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  return `${minutes}m ${remainder}s`;
}

/**
 * @description Inputs for the trajectory virtualization window
 * @interface TrajectoryViewport
 * @category Client
 */
export interface TrajectoryViewport {
  readonly scrollTop: number;
  readonly viewportHeight: number;
  readonly rowHeight?: number;
  readonly overscan?: number;
}

/**
 * @description A bounded slice of trajectory rows with spacer heights
 * @interface TrajectoryWindow
 * @category Client
 */
export interface TrajectoryWindow<T> {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly offsetTop: number;
  readonly offsetBottom: number;
  readonly totalHeight: number;
  readonly rows: readonly T[];
}

/**
 * @description Window a long trajectory ledger to the visible rows
 * @summary Renders only the rows intersecting the viewport plus overscan, so a
 * session with thousands of events mounts a bounded number of DOM nodes. Top
 * and bottom spacer heights preserve the full scroll geometry.
 * @param {T[]} rows - the full ordered row list.
 * @param {TrajectoryViewport} viewport - current scroll offset and size.
 * @return {TrajectoryWindow<T>} the visible slice and spacer heights.
 * @function virtualizeTrajectory
 * @category Client
 */
export function virtualizeTrajectory<T>(
  rows: readonly T[],
  viewport: TrajectoryViewport,
): TrajectoryWindow<T> {
  const rowHeight =
    viewport.rowHeight && viewport.rowHeight > 0
      ? viewport.rowHeight
      : TRAJECTORY_ROW_HEIGHT;
  const overscan =
    viewport.overscan && viewport.overscan > 0 ? Math.floor(viewport.overscan) : 6;
  const total = rows.length;
  const totalHeight = total * rowHeight;
  if (total === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      offsetTop: 0,
      offsetBottom: 0,
      totalHeight: 0,
      rows: [],
    };
  }
  const height =
    Number.isFinite(viewport.viewportHeight) && viewport.viewportHeight > 0
      ? viewport.viewportHeight
      : rowHeight * 10;
  const scrollTop =
    Number.isFinite(viewport.scrollTop) && viewport.scrollTop > 0
      ? viewport.scrollTop
      : 0;
  const firstVisible = Math.floor(scrollTop / rowHeight);
  const visibleCount = Math.ceil(height / rowHeight);
  const startIndex = Math.max(0, Math.min(total, firstVisible - overscan));
  const endIndex = Math.max(
    startIndex,
    Math.min(total, firstVisible + visibleCount + overscan),
  );
  return {
    startIndex,
    endIndex,
    offsetTop: startIndex * rowHeight,
    offsetBottom: Math.max(0, (total - endIndex) * rowHeight),
    totalHeight,
    rows: rows.slice(startIndex, endIndex),
  };
}
