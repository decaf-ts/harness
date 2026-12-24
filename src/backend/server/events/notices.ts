import "reflect-metadata";
import type { MessageEvent } from "@nestjs/common";
import {
  NOTICE_SSE_EVENT,
  type HarnessNotice,
} from "../../../shared/notices";
import {
  SESSION_CHANGE_CHANNEL,
  type SessionChange,
} from "../../core/events/EventBus";
import {
  INTERACTION_LIVE_CHANNEL,
  type InteractionLiveFrame,
} from "../../core/events/interaction-events";
import { SESSION_TITLE_EVENT } from "../../core/session/titles";
import type { SessionEvent } from "../../../shared/session/models";
import type { InteractionLiveFrame as Frame } from "../../core/events/interaction-events";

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
    return { type: "session-created", sessionId: change.sessionId };
  }
  if (change.type === "removed") {
    return { type: "session-removed", sessionId: change.sessionId };
  }
  if (change.type === "updated" && change.titleChanged) {
    return { type: "session-title", sessionId: change.sessionId };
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
 * @description Map one server channel payload onto a short notice
 * @summary The single vocabulary map of the notice stream: plugin catalogue
 * changes, session row changes, turn boundaries, title changes and pending
 * interactions. Anything else produces no notice.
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
