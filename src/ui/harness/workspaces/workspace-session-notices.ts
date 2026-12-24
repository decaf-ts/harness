/**
 * @module harness-ui/workspaces/workspace-session-notices
 * @description Pure derivation of the session list live state from short notices.
 * @summary A notice names a session change and never carries its data, so the
 * list patches its own signals from the notices it already has (state marks)
 * or from the one session it reads for a created or renamed line.
 */
import type { HarnessNotice } from "@decaf-ts/harness/shared";
import type { SessionRowStatus } from "./harness-workspace-sessions-list/harness-session-list.model";

/** Live state per session id, overlaid on the workspace activity snapshot. */
export type SessionLiveStates = Readonly<Record<string, SessionRowStatus>>;

/**
 * @description Apply one notice to the live state map
 * @summary A turn start marks the session running, a turn end of any kind
 * marks it idle (overriding a stale activity snapshot), a pending interaction
 * marks it waiting and a resolved one goes back to running. Other notices do
 * not change the state map.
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
    if (notice.state === "running") {
      return current[notice.sessionId] === "running"
        ? current
        : { ...current, [notice.sessionId]: "running" };
    }
    return current[notice.sessionId] === "idle"
      ? current
      : { ...current, [notice.sessionId]: "idle" };
  }
  if (notice.type === "session-waiting") {
    if (notice.state === "waiting") {
      return current[notice.sessionId] === "waiting"
        ? current
        : { ...current, [notice.sessionId]: "waiting" };
    }
    const previous = current[notice.sessionId];
    if (previous !== "waiting") return current;
    return { ...current, [notice.sessionId]: "running" };
  }
  if (notice.type === "session-removed") {
    if (!(notice.sessionId in current)) return current;
    const next = { ...current };
    delete next[notice.sessionId];
    return next;
  }
  return current;
}

/**
 * @description Whether a notice asks for one session to be read
 * @summary A created or renamed session needs its line from the server; the
 * other notices patch the list without a read.
 * @param {HarnessNotice} notice - the notice to classify.
 * @return {boolean} true when the notice names a session the list must read.
 * @function noticeReadsSession
 */
export function noticeReadsSession(notice: HarnessNotice): boolean {
  return notice.type === "session-created" || notice.type === "session-title";
}
