import "reflect-metadata";
import type { MessageEvent } from "@nestjs/common";
import {
  NOTICE_SSE_EVENT,
  type HarnessNotice,
  type SessionNoticeScope,
} from "../../../shared/notices";
import {
  SESSION_CHANGE_CHANNEL,
  type SessionChange,
} from "../../core/events/EventBus";
import {
  INTERACTION_LIVE_CHANNEL,
  type InteractionLiveFrame,
} from "../../core/events/interaction-events";
import {
  APPROVAL_REQUESTED_CHANNEL,
  APPROVAL_RESOLVED_CHANNEL,
} from "../../core/tools/ApprovalBrokerService";
import { SESSION_TITLE_EVENT } from "../../core/session/titles";
import type { SessionEvent } from "../../../shared/session/models";
import type { InteractionLiveFrame as Frame } from "../../core/events/interaction-events";

/** Optional row scope of a session notice, copied from a session change when known. */
function noticeScope(
  source: { workspaceId?: unknown; parentSessionId?: unknown; origin?: unknown } | null | undefined
): SessionNoticeScope {
  const scope: SessionNoticeScope = {};
  if (typeof source?.workspaceId === "string" && source.workspaceId.length > 0) {
    (scope as { workspaceId?: string }).workspaceId = source.workspaceId;
  }
  if (typeof source?.parentSessionId === "string" && source.parentSessionId.length > 0) {
    (scope as { parentSessionId?: string }).parentSessionId = source.parentSessionId;
  }
  if (typeof source?.origin === "string" && source.origin.length > 0) {
    (scope as { origin?: string }).origin = source.origin;
  }
  return scope;
}

/**
 * @description Map one `session/event` payload onto a short notice
 * @summary Only the turn boundaries and the title event become notices; every
 * other durable event stays on the session stream.
 * @param {SessionEvent} event - the durable session event just appended.
 * @return {HarnessNotice | undefined} the notice, or `undefined` for other events.
 * @function sessionEventNotice
 * @category Server
 */
export function sessionEventNotice(
  event: SessionEvent
): HarnessNotice | undefined {
  if (!event || typeof event.type !== "string") return undefined;
  if (event.type === "turn/start") {
    return { type: "session-turn", sessionId: event.sessionId, state: "running" };
  }
  if (event.type === "turn/end") {
    const status = event.payload?.["status"];
    const state =
      status === "failed"
        ? "failed"
        : status === "cancelled"
          ? "cancelled"
          : "ended";
    return { type: "session-turn", sessionId: event.sessionId, state };
  }
  if (event.type === SESSION_TITLE_EVENT) {
    return { type: "session-title", sessionId: event.sessionId };
  }
  return undefined;
}

/**
 * @description Map one `session/change` payload onto a short notice
 * @param {SessionChange} change - the session row change.
 * @return {HarnessNotice | undefined} the notice, or `undefined` for an update
 * that changed nothing the list shows.
 * @function sessionChangeNotice
 * @category Server
 */
export function sessionChangeNotice(
  change: SessionChange
): HarnessNotice | undefined {
  if (!change || typeof change.sessionId !== "string") return undefined;
  if (change.type === "created" || change.type === "restored") {
    return {
      type: "session-created",
      sessionId: change.sessionId,
      ...noticeScope(change),
    };
  }
  if (change.type === "removed") {
    return { type: "session-removed", sessionId: change.sessionId };
  }
  if (change.type === "updated" && change.titleChanged) {
    return {
      type: "session-title",
      sessionId: change.sessionId,
      ...noticeScope(change),
    };
  }
  return undefined;
}

/**
 * @description Map one interaction live frame onto a waiting notice
 * @param {InteractionLiveFrame} frame - the interaction frame.
 * @return {HarnessNotice} the waiting or resolved notice.
 * @function interactionNotice
 * @category Server
 */
export function interactionNotice(frame: InteractionLiveFrame): HarnessNotice {
  const pending =
    frame?.interaction?.status === "pending" &&
    (frame.type === "interaction/question" ||
      frame.type === "interaction/approval");
  return {
    type: "session-waiting",
    sessionId: frame.sessionId,
    state: pending ? "waiting" : "resolved",
  };
}

/**
 * @description Map one tool approval channel payload onto a waiting notice
 * @summary The approval broker opens `approval/requested` and settles
 * `approval/resolved`; both name the session through their request. A request
 * without a session produces no notice.
 * @param {string} channel - the approval channel name.
 * @param {unknown} data - the published broker payload.
 * @return {HarnessNotice | undefined} the waiting or resolved notice, or `undefined`.
 * @function approvalNotice
 * @category Server
 */
export function approvalNotice(
  channel: string,
  data: unknown
): HarnessNotice | undefined {
  const payload = data as
    | { id?: unknown; request?: { sessionId?: unknown } }
    | null
    | undefined;
  const sessionId = payload?.request?.sessionId;
  if (typeof sessionId !== "string" || sessionId.length === 0) return undefined;
  if (channel === APPROVAL_REQUESTED_CHANNEL) {
    return { type: "session-waiting", sessionId, state: "waiting" };
  }
  if (channel === APPROVAL_RESOLVED_CHANNEL) {
    return { type: "session-waiting", sessionId, state: "resolved" };
  }
  return undefined;
}

/**
 * @description Map one server channel payload onto a short notice
 * @summary The single vocabulary map of the notice stream: plugin catalogue
 * changes, session row changes, turn boundaries, title changes, pending
 * interactions and tool approvals. Anything else produces no notice.
 * @param {string} channel - the bus channel name.
 * @param {unknown} data - the dispatched payload.
 * @return {HarnessNotice | undefined} the notice, when the channel maps to one.
 * @function noticeOf
 * @category Server
 */
export function noticeOf(channel: string, data: unknown): HarnessNotice | undefined {
  if (channel === "plugin.catalog") {
    return { type: "plugins" };
  }
  if (channel === SESSION_CHANGE_CHANNEL) {
    return sessionChangeNotice(data as SessionChange);
  }
  if (channel === "session/event") {
    return sessionEventNotice(data as SessionEvent);
  }
  if (channel === INTERACTION_LIVE_CHANNEL) {
    return interactionNotice(data as Frame);
  }
  if (
    channel === APPROVAL_REQUESTED_CHANNEL ||
    channel === APPROVAL_RESOLVED_CHANNEL
  ) {
    return approvalNotice(channel, data);
  }
  return undefined;
}

/**
 * @description Serialize one notice into a Nest SSE message
 * @param {HarnessNotice} notice - the notice.
 * @param {number} [seq] - stream-local frame counter, so every frame has an id.
 * @return {MessageEvent} the `{ id, type, data }` message.
 * @function toNoticeMessageEvent
 * @category Server
 */
export function toNoticeMessageEvent(
  notice: HarnessNotice,
  seq = 0
): MessageEvent {
  const sessionId =
    "sessionId" in notice && typeof notice.sessionId === "string"
      ? notice.sessionId
      : "";
  return {
    id: `${notice.type}:${sessionId}:${seq}`,
    type: NOTICE_SSE_EVENT,
    data: notice,
  };
}
