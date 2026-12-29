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
import type {
  WorkspaceActivityScope,
  WorkspaceSessionActivity,
} from "../workspace/types";

const log = Logging.for("HarnessSessionArchive");
const DESCENDANT_INDEX_KEY = "session:descendants";
const MAX_ARCHIVE_STOP_PASSES = 8;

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
  /** Whether a session currently has a running turn. */
  isTurnRunning(sessionId: string): boolean;
  /** Reads the header of one session; rejects with SessionNotFoundError when it does not exist. */
  getSession(sessionId: string): Promise<Session>;
  /** Aborts the running turns of a session with the given reason. */
  cancelRunningTurns(
    sessionId: string,
    reason?: unknown
  ): number | Promise<unknown>;
}

/**
 * @description Extra seams of session archive admission
 * @summary The archived-session lookup refuses later model steps beneath an
 * archived ancestor; absent, no pre-step is refused.
 * @interface SessionArchiveAdmissionOptions
 * @category Session
 */
export interface SessionArchiveAdmissionOptions {
  /** Whether a session is in the workspace archive set. */
  isArchived?: (sessionId: string) => boolean | Promise<boolean>;
}

interface DescendantEntry {
  id: string;
  label: string;
  depth: number;
  time: number;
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

async function buildDescendantIndex(
  sessions: SessionArchiveAdmission
): Promise<Map<string, DescendantEntry[]>> {
  const byParent = new Map<string, DescendantEntry[]>();
  for (const sessionId of sessions.runningSessionIds()) {
    if (!sessions.isTurnRunning(sessionId)) continue;
    const row = await readSession(sessions, sessionId);
    if (!row || !sessions.isTurnRunning(sessionId)) continue;
    const ancestors: Array<{ parentId: string; depth: number }> = [];
    let current: Session | undefined = row;
    let depth = 0;
    const seen = new Set<string>([row.sessionId]);
    let alive = true;
    while (
      current &&
      DELEGATED_SESSION_ORIGINS.has(current.origin ?? "") &&
      !current.taskId
    ) {
      const parentId = current.parentSessionId;
      if (!parentId) break;
      depth += 1;
      ancestors.push({ parentId, depth });
      if (seen.has(parentId)) break;
      seen.add(parentId);
      current = await readSession(sessions, parentId);
      if (!sessions.isTurnRunning(sessionId)) {
        alive = false;
        break;
      }
    }
    if (!alive || !sessions.isTurnRunning(sessionId)) continue;
    const label = row.title?.trim() || row.sessionId;
    const time = sessionTime(row);
    for (const ancestor of ancestors) {
      const list = byParent.get(ancestor.parentId) ?? [];
      list.push({
        id: row.sessionId,
        label,
        depth: ancestor.depth,
        time,
      });
      byParent.set(ancestor.parentId, list);
    }
  }
  for (const [parentId, list] of byParent) {
    list.sort(
      (a, b) =>
        a.depth - b.depth ||
        a.time - b.time ||
        a.id.localeCompare(b.id)
    );
    byParent.set(parentId, list);
  }
  return byParent;
}

function descendantIndex(
  sessions: SessionArchiveAdmission,
  scope: WorkspaceActivityScope
): Promise<Map<string, DescendantEntry[]>> {
  const existing = scope.cache.get(DESCENDANT_INDEX_KEY) as
    | Promise<Map<string, DescendantEntry[]>>
    | undefined;
  if (existing) return existing;
  const pending = buildDescendantIndex(sessions).catch((error: unknown) => {
    scope.cache.delete(DESCENDANT_INDEX_KEY);
    throw error;
  });
  scope.cache.set(DESCENDANT_INDEX_KEY, pending);
  return pending;
}

async function runningDelegatedDescendants(
  sessions: SessionArchiveAdmission,
  parentSessionId: string,
  scope: WorkspaceActivityScope
): Promise<{ id: string; label: string }[]> {
  const index = await descendantIndex(sessions, scope);
  return (index.get(parentSessionId) ?? [])
    .filter((entry) => sessions.isTurnRunning(entry.id))
    .map((entry) => ({ id: entry.id, label: entry.label }));
}

async function archivedAncestor(
  sessions: SessionArchiveAdmission,
  isArchived: (sessionId: string) => boolean | Promise<boolean>,
  sessionId: string
): Promise<boolean> {
  const seen = new Set<string>([sessionId]);
  let current = await readSession(sessions, sessionId);
  while (
    current &&
    DELEGATED_SESSION_ORIGINS.has(current.origin ?? "") &&
    !current.taskId
  ) {
    const parentId = current.parentSessionId;
    if (!parentId || seen.has(parentId)) break;
    seen.add(parentId);
    if (await isArchived(parentId)) return true;
    current = await readSession(sessions, parentId);
  }
  return false;
}

/**
 * @description Answer archive admission and stop requests from running session headers
 * @summary Reports every running delegated descendant of the session, made by
 * any producer and at every depth, as the `subagent` family on
 * `workspace/session-activity`, using the title of its session header as its
 * name, parents before their own descendants. A read of many sessions shares
 * one running-descendant index through the payload scope, and each child is
 * checked for liveness again after the header reads and before it is named. On
 * `workspace/session-stop`, repeats the search (bounded) until no running
 * descendant is left, aborting each descendant's running turns. A conversation
 * with `taskId` stops the walk: it is no running descendant of its parent, and
 * an archived ancestor does not reject its steps. When `isArchived` is given,
 * `agent/pre-step` refuses later steps beneath an archived ancestor, without
 * touching forks or normal conversations. All listeners live until the
 * returned disposer runs.
 * @param {EventBus} bus - event bus carrying the workspace session channels.
 * @param {SessionArchiveAdmission} sessions - session log seam that lists running ids, reads headers and cancels turns.
 * @param {SessionArchiveAdmissionOptions} [options] - optional archived-session lookup for pre-step refusal.
 * @return {function(): void} disposer that removes all registrations.
 * @function registerSessionArchiveAdmission
 * @category Session
 */
export function registerSessionArchiveAdmission(
  bus: Pick<EventBus, "register">,
  sessions: SessionArchiveAdmission,
  options: SessionArchiveAdmissionOptions = {}
): () => void {
  const disposeActivity = bus.register<WorkspaceActivityPayload>(
    WORKSPACE_SESSION_ACTIVITY_CHANNEL,
    "waterfall",
    async (payload, next) => {
      const scope: WorkspaceActivityScope = payload.scope ?? {
        cache: new Map(),
      };
      const found = await runningDelegatedDescendants(
        sessions,
        payload.sessionId,
        scope
      );
      const rest = await next();
      const running = found.filter((child) =>
        sessions.isTurnRunning(child.id)
      );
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
      let emptyPasses = 0;
      for (let pass = 0; pass < MAX_ARCHIVE_STOP_PASSES; pass += 1) {
        const running = await runningDelegatedDescendants(
          sessions,
          sessionId,
          { cache: new Map() }
        );
        if (running.length === 0) {
          emptyPasses += 1;
          if (emptyPasses >= 2) break;
          continue;
        }
        emptyPasses = 0;
        for (const child of running) {
          if (!sessions.isTurnRunning(child.id)) continue;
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
    }
  );
  const isArchived = options.isArchived;
  const disposePreStep = isArchived
    ? bus.register<Record<string, unknown>>(
        "agent/pre-step",
        "waterfall",
        async (payload, next) => {
          const sessionId =
            typeof payload?.sessionId === "string" ? payload.sessionId : "";
          if (!sessionId) return next();
          if (await archivedAncestor(sessions, isArchived, sessionId)) {
            return { kind: "reject" };
          }
          return next();
        }
      )
    : () => undefined;
  return () => {
    disposePreStep();
    disposeStop();
    disposeActivity();
  };
}
