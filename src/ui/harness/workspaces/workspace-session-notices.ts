/**
 * @module harness-ui/workspaces/workspace-session-notices
 * @description Pure derivation of the session list live state from short notices.
 * @summary A notice names a session change and never carries its data, so the
 * list patches its own signals from the notices it already has (separate
 * running and waiting counts) or from the one session it reads for a created or
 * renamed line. A notice whose optional scope names a child session or another
 * workspace asks for no read.
 */
import type { HarnessNotice } from "@decaf-ts/harness/shared";
import type { SessionLiveState } from "./harness-workspace-sessions-list/harness-session-list.model";

/** Live state per session id, overlaid on the workspace activity snapshot. */
export type SessionLiveStates = Readonly<Record<string, SessionLiveState>>;

const EMPTY_LIVE: SessionLiveState = { running: false, waiting: false, waitingCount: 0 };

/** Normalize a stored state, keeping running and waiting independent. */
function stateOf(current: SessionLiveStates, sessionId: string): SessionLiveState {
  const existing = current[sessionId];
  if (!existing) return EMPTY_LIVE;
  return {
    running: existing.running === true,
    waiting: existing.waiting === true,
    waitingCount:
      typeof existing.waitingCount === "number" && existing.waitingCount > 0
        ? existing.waitingCount
        : existing.waiting === true ? 1 : 0,
  };
}

/**
 * @description Apply one notice to the live state map
 * @summary Running and waiting are independent fields. A turn start marks
 * running and a turn end clears only running; a pending question or approval
 * adds one waiting request and a resolved one removes it, so answering one of
 * two pending questions keeps the session waiting, and a question outside a
 * turn resolves back to idle (not running). Other notices do not change the
 * state map.
 * @param {SessionLiveStates} current - the current state map.
 * @param {HarnessNotice} notice - the notice to apply.
 * @return {SessionLiveStates} the next state map (the same one when unchanged).
 * @function applyLiveNotice
 */
export function applyLiveNotice(
  current: SessionLiveStates,
  notice: HarnessNotice
): SessionLiveStates {
  if (notice.type === "session-turn") {
    const state = stateOf(current, notice.sessionId);
    if (notice.state === "running") {
      if (state.running) return current;
      return { ...current, [notice.sessionId]: { ...state, running: true } };
    }
    if (!state.running) return current;
    return { ...current, [notice.sessionId]: { ...state, running: false } };
  }
  if (notice.type === "session-waiting") {
    const state = stateOf(current, notice.sessionId);
    if (notice.state === "waiting") {
      const count = (state.waiting ? state.waitingCount ?? 1 : 0) + 1;
      return {
        ...current,
        [notice.sessionId]: { ...state, waiting: true, waitingCount: count },
      };
    }
    if (!state.waiting) return current;
    const count = Math.max(0, (state.waitingCount ?? 1) - 1);
    return {
      ...current,
      [notice.sessionId]: {
        ...state,
        waiting: count > 0,
        waitingCount: count,
      },
    };
  }
  if (notice.type === "session-removed") {
    if (!(notice.sessionId in current)) return current;
    const next = { ...current };
    delete next[notice.sessionId];
    return next;
  }
  return current;
}

/** Origins of child sessions the list does not show as their own row. */
const CHILD_SESSION_ORIGINS = new Set(["subagent", "agentic", "workflow"]);

/**
 * @description Whether a notice asks for one session to be read
 * @summary A created or renamed session needs its line from the server; the
 * other notices patch the list without a read. A notice that names a child
 * session, or a workspace other than the list's scoped workspace, needs no
 * read.
 * @param {HarnessNotice} notice - the notice to classify.
 * @param {{ workspaceId?: string | null } | string | null} [scope] - the list workspace scope, when any.
 * @return {boolean} true when the notice names a session the list must read.
 * @function noticeReadsSession
 */
export function noticeReadsSession(
  notice: HarnessNotice,
  scope?: { workspaceId?: string | null } | string | null
): boolean {
  if (notice.type !== "session-created" && notice.type !== "session-title") {
    return false;
  }
  const origin = notice.origin;
  if (
    (origin && CHILD_SESSION_ORIGINS.has(origin)) ||
    (notice.parentSessionId && origin && origin !== "fork" && origin !== "rewind")
  ) {
    return false;
  }
  const workspaceId =
    typeof scope === "string" || scope === null || scope === undefined
      ? scope
      : scope.workspaceId;
  if (
    workspaceId &&
    notice.workspaceId &&
    notice.workspaceId !== workspaceId
  ) {
    return false;
  }
  return true;
}
