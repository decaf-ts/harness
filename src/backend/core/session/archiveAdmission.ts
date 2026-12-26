import { Logging } from "@decaf-ts/logging";
import { SessionNotFoundError } from "../../../shared/errors";
import {
  DELEGATED_SESSION_ORIGINS,
  type Session,
} from "../../../shared/session/models";
import type { EventBus } from "../events/EventBus";
import {
  WORKSPACE_SESSION_ACTIVITY_CHANNEL,
  WORKSPACE_SESSION_STOP_CHANNEL,
  type WorkspaceActivityPayload,
} from "../workspace/WorkspaceRegistry";
import type { WorkspaceSessionActivity } from "../workspace/types";

const log = Logging.for("HarnessSessionArchive");

/**
 * @description Session-log seam used to find and stop running delegated descendants
 * @summary A session header names its parent and origin, so every producer of
 * sub-agent sessions is covered without registering itself. The search starts
 * from the turns that run now and walks their parents, so its cost follows
 * running work instead of every session that exists.
 * @interface SessionArchiveAdmission
 * @category Session
 */
export interface SessionArchiveAdmission {
  /** Ids of the sessions that currently have a running turn. */
  runningSessionIds(): string[];
  /** Reads the header of one session; rejects with SessionNotFoundError when it does not exist. */
  getSession(sessionId: string): Promise<Session>;
  /** Aborts the running turns of a session with the given reason. */
  cancelRunningTurns(
    sessionId: string,
    reason?: unknown
  ): number | Promise<unknown>;
}

function sessionTime(session: Session): number {
  const value = session.createdAt
    ? +new Date(session.createdAt as unknown as string | number | Date)
    : 0;
  return Number.isFinite(value) ? value : 0;
}

async function readSession(
  sessions: SessionArchiveAdmission,
  sessionId: string
): Promise<Session | undefined> {
  try {
    return await sessions.getSession(sessionId);
  } catch (error: unknown) {
    if (error instanceof SessionNotFoundError) return undefined;
    throw error;
  }
}

async function delegatedDepth(
  sessions: SessionArchiveAdmission,
  row: Session,
  parentSessionId: string
): Promise<number> {
  let current: Session | undefined = row;
  let depth = 0;
  const seen = new Set<string>();
  while (current && !seen.has(current.sessionId)) {
    seen.add(current.sessionId);
    if (!DELEGATED_SESSION_ORIGINS.has(current.origin ?? "")) return 0;
    const parentId = current.parentSessionId;
    if (!parentId) return 0;
    depth += 1;
    if (parentId === parentSessionId) return depth;
    current = await readSession(sessions, parentId);
  }
  return 0;
}

async function runningDelegatedDescendants(
  sessions: SessionArchiveAdmission,
  parentSessionId: string
): Promise<{ id: string; label: string }[]> {
  const running: Array<{ row: Session; depth: number }> = [];
  for (const sessionId of sessions.runningSessionIds()) {
    const row = await readSession(sessions, sessionId);
    if (!row) continue;
    const depth = await delegatedDepth(sessions, row, parentSessionId);
    if (depth > 0) running.push({ row, depth });
  }
  running.sort(
    (a, b) =>
      a.depth - b.depth ||
      sessionTime(a.row) - sessionTime(b.row) ||
      a.row.sessionId.localeCompare(b.row.sessionId)
  );
  return running.map(({ row }) => ({
    id: row.sessionId,
    label: row.title?.trim() || row.sessionId,
  }));
}

/**
 * @description Answer archive admission and stop requests from running session headers
 * @summary Reports every running delegated descendant of the session, made by
 * any producer and at every depth, as the `subagent` family on
 * `workspace/session-activity`, using the title of its session header as its
 * name, parents before their own descendants. On `workspace/session-stop`,
 * aborts each descendant's running turns. Both listeners live until the
 * returned disposer runs.
 * @param {EventBus} bus - event bus carrying the workspace session channels.
 * @param {SessionArchiveAdmission} sessions - session log seam that lists running ids, reads headers and cancels turns.
 * @return {function(): void} disposer that removes both registrations.
 * @function registerSessionArchiveAdmission
 * @category Session
 */
export function registerSessionArchiveAdmission(
  bus: Pick<EventBus, "register">,
  sessions: SessionArchiveAdmission
): () => void {
  const disposeActivity = bus.register<WorkspaceActivityPayload>(
    WORKSPACE_SESSION_ACTIVITY_CHANNEL,
    "waterfall",
    async (payload, next) => {
      const running = await runningDelegatedDescendants(
        sessions,
        payload.sessionId
      );
      const rest = await next();
      if (running.length === 0) return rest;
      const own: WorkspaceSessionActivity = {
        kind: "subagent",
        items: running.map((child) => ({ id: child.id, label: child.label })),
      };
      return { ...rest, activity: [own, ...(rest.activity ?? [])] };
    }
  );
  const disposeStop = bus.register<{ sessionId?: unknown }>(
    WORKSPACE_SESSION_STOP_CHANNEL,
    "parallel",
    async (payload) => {
      const sessionId =
        typeof payload?.sessionId === "string" ? payload.sessionId : "";
      if (!sessionId) return;
      const running = await runningDelegatedDescendants(sessions, sessionId);
      for (const child of running) {
        try {
          await sessions.cancelRunningTurns(child.id, "session archived");
        } catch (error: unknown) {
          // One child refusing its cancel must not keep its siblings running for an archived parent.
          log.warn(
            `session: stopping running descendant "${child.id}" for an archived Session failed: ${String(error)}`
          );
        }
      }
    }
  );
  return () => {
    disposeStop();
    disposeActivity();
  };
}
