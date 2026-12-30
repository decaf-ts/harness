import "reflect-metadata";
import { type HarnessNotice, type SessionNoticeScope } from "../../../shared/notices";
import { BUDGET_ALERT_CHANNEL } from "../services/BudgetService";
import {
  SESSION_CHANGE_CHANNEL,
  type SessionChange,
} from "../../core/events/EventBus";
import type { SessionLiveState } from "../../core/session/liveState";
import { SESSION_TITLE_EVENT } from "../../core/session/titles";
import {
  GOAL_ACTIVATION_EVENT,
  GOAL_CHANGE_EVENT,
} from "../../core/goal/types";
import { WORKSPACE_REGISTRY_CHANNEL } from "../../core/workspace/WorkspaceRegistry";
import type { SessionEvent } from "../../../shared/session/models";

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
 * @summary The title event and a durable goal mutation become notices; every other durable event
 * stays on the session stream.
 * @param {SessionEvent} event - the durable session event just appended.
 * @return {HarnessNotice | undefined} the notice, or `undefined` for other events.
 * @function sessionEventNotice
 * @category Server
 */
export function sessionEventNotice(
  event: SessionEvent
): HarnessNotice | undefined {
  if (!event || typeof event.type !== "string") return undefined;
  if (event.type === SESSION_TITLE_EVENT) {
    return { type: "session-title", sessionId: event.sessionId };
  }
  if (event.type === GOAL_CHANGE_EVENT) {
    return { type: "session-goal", sessionId: event.sessionId };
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
  if (change.type === "deleted") {
    return { type: "session-deleted", sessionId: change.sessionId };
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
 * @description The notice of what a session does now
 * @param {SessionLiveState} state - the whole state, as the workspace registry read it.
 * @return {HarnessNotice} the notice.
 * @function sessionLiveNotice
 * @category Server
 */
export function sessionLiveNotice(state: SessionLiveState): HarnessNotice {
  const { sessionId, running, waiting, rev } = state;
  return { type: "session-live", sessionId, running, waiting, rev };
}

/**
 * @description Map one server channel payload onto a short notice
 * @summary Plugin catalogue changes, session row changes, title and goal changes, activation changes,
 * a removed workspace and budget alerts. What a session does now is read, not mapped: see
 * {@link sessionLiveNotice}. Anything else produces no notice.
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
  if (channel === WORKSPACE_REGISTRY_CHANNEL) {
    const frame = data as
      | { type?: unknown; workspaceId?: unknown; sessionId?: unknown }
      | null
      | undefined;
    if (frame?.type === "remove" && typeof frame.workspaceId === "string" && frame.workspaceId.length > 0) {
      return { type: "workspace-removed", workspaceId: frame.workspaceId };
    }
    if (
      (frame?.type === "pinned" || frame?.type === "unread") &&
      typeof frame.sessionId === "string" &&
      frame.sessionId.length > 0
    ) {
      return { type: "session-marks", sessionId: frame.sessionId };
    }
    return undefined;
  }
  if (channel === GOAL_ACTIVATION_EVENT) {
    const payload = data as { sessionId?: unknown } | null | undefined;
    return typeof payload?.sessionId === "string" && payload.sessionId.length > 0
      ? { type: "session-goal", sessionId: payload.sessionId }
      : undefined;
  }
  if (channel === "session/event") {
    return sessionEventNotice(data as SessionEvent);
  }
  if (channel === BUDGET_ALERT_CHANNEL) {
    const alert = data as
      | {
          scope?: unknown;
          name?: unknown;
          limit?: unknown;
          state?: unknown;
          ask?: unknown;
        }
      | null
      | undefined;
    if (
      !alert ||
      (alert.scope !== "company" && alert.scope !== "project") ||
      typeof alert.name !== "string" ||
      typeof alert.limit !== "string" ||
      (alert.state !== "warning" && alert.state !== "hard-stop")
    ) {
      return undefined;
    }
    return {
      type: "budget",
      scope: alert.scope,
      name: alert.name,
      limit: alert.limit,
      state: alert.state,
      ask: alert.ask === true,
    };
  }
  return undefined;
}
