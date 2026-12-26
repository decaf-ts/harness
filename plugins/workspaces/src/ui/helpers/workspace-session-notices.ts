/**
 * @module harness-workspaces/ui/helpers/workspace-session-notices
 * @description What the session list takes from the short notices of the tab.
 * @summary A `session-live` notice carries the whole live state of its session
 * and the order of its reading; the newest reading wins, whatever the order of
 * arrival. A created or renamed line is read alone from the server; a notice
 * whose optional scope names a child session or another workspace asks for no
 * read.
 */
import type { HarnessNotice } from "@decaf-ts/harness/shared";
import type { WorkspaceView } from "@harness/ui";
import type { SessionLiveReading } from "../components/harness-workspace-sessions-list/harness-session-list.model";

/** Newest live state per session id, from the notices. */
export type SessionLiveStates = Readonly<Record<string, SessionLiveReading>>;

/**
 * @description Join one notice with the live states
 * @param {SessionLiveStates} current - the current states.
 * @param {HarnessNotice} notice - the notice to join.
 * @return {SessionLiveStates} the next states; the same ones when the notice is
 * not `session-live` or is older than what is known.
 * @function applyLiveNotice
 */
export function applyLiveNotice(
  current: SessionLiveStates,
  notice: HarnessNotice
): SessionLiveStates {
  if (notice.type !== "session-live") return current;
  const { sessionId, running, waiting, rev } = notice;
  const known = current[sessionId];
  if (known && known.rev >= rev) return current;
  return { ...current, [sessionId]: { running, waiting, rev } };
}

/**
 * @description Drop the live states a list load makes useless
 * @summary A state no newer than every workspace of the answer says nothing more
 * than the answer. A session of no workspace has nothing there, so it loses its
 * mark instead of keeping one that nothing may ever clear.
 * @param {SessionLiveStates} current - the current states.
 * @param {readonly WorkspaceView[]} workspaces - the workspaces just loaded.
 * @param {number} before - newest reading known when the load began, for an answer without `rev`.
 * @return {SessionLiveStates} the states newer than the answer.
 * @function dropLoadedLiveStates
 */
export function dropLoadedLiveStates(
  current: SessionLiveStates,
  workspaces: readonly WorkspaceView[],
  before: number
): SessionLiveStates {
  const revs = workspaces.flatMap(({ activity }) => activity?.rev ?? []);
  const loaded = revs.length ? Math.min(...revs) : before;
  return Object.fromEntries(
    Object.entries(current).filter(([, state]) => state.rev > loaded)
  );
}

/** Order of the newest live state, `0` without any. */
export function newestLiveReading(current: SessionLiveStates): number {
  return Math.max(0, ...Object.values(current).map((state) => state.rev));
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
