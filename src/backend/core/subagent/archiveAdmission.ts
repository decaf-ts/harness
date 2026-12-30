import { Logging } from "@decaf-ts/logging";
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

const log = Logging.for("HarnessSubagentArchive");
const ACTIVE_DESCENDANTS_KEY = "subagent:active-descendants";

/**
 * @description Session-scoped seam of running subagents for archive admission
 * @summary A producer that cannot show its descendants in session headers
 * registers this seam so archive admission can report and stop its children.
 * @interface SubagentArchiveAdmission
 * @category Subagent
 */
export interface SubagentArchiveAdmission {
  /** Lists the running descendants of a parent session with their labels. */
  activeDescendants(parentSessionId: string): { id: string; label: string }[];
  /** Optional batch map of descendants by ancestor, built once per activity read. */
  activeDescendantMap?(): Map<string, { id: string; label: string }[]>;
  /** Whether a child is still active, used to filter a cached batch map. */
  isActive?(childSessionId: string): boolean;
  /** Cancels one running child and returns whether it was cancelled. */
  cancel(childSessionId: string, reason?: string): Promise<boolean>;
}

async function descendantsFor(
  subagents: SubagentArchiveAdmission,
  parentSessionId: string,
  scope: WorkspaceActivityScope
): Promise<{ id: string; label: string }[]> {
  if (typeof subagents.activeDescendantMap !== "function") {
    return subagents.activeDescendants(parentSessionId);
  }
  const existing = scope.cache.get(ACTIVE_DESCENDANTS_KEY) as
    | Promise<Map<string, { id: string; label: string }[]>>
    | undefined;
  let pending = existing;
  if (!pending) {
    pending = Promise.resolve()
      .then(() => subagents.activeDescendantMap!())
      .catch((error: unknown) => {
        scope.cache.delete(ACTIVE_DESCENDANTS_KEY);
        throw error;
      });
    scope.cache.set(ACTIVE_DESCENDANTS_KEY, pending);
  }
  const descendants = (await pending).get(parentSessionId) ?? [];
  return descendants.filter(
    (child) => subagents.isActive?.(child.id) ?? true
  );
}

/**
 * @description Answer archive admission and stop requests for a session's running sub-agents
 * @summary Reports every running subagent descendant with its own label as the
 * `subagent` family on `workspace/session-activity`, and cancels each of them
 * on `workspace/session-stop` as its parent would. Both listeners live until
 * the returned disposer runs.
 * @param {EventBus} bus - event bus carrying the workspace session channels.
 * @param {SubagentArchiveAdmission} subagents - live subagent seam that lists descendants and cancels them.
 * @return {function(): void} disposer that removes both registrations.
 * @function registerSubagentArchiveAdmission
 * @category Subagent
 */
export function registerSubagentArchiveAdmission(
  bus: Pick<EventBus, "register">,
  subagents: SubagentArchiveAdmission
): () => void {
  const disposeActivity = bus.register<WorkspaceActivityPayload>(
    WORKSPACE_SESSION_ACTIVITY_CHANNEL,
    "waterfall",
    async (payload, next) => {
      const scope: WorkspaceActivityScope = payload.scope ?? {
        cache: new Map(),
      };
      const found = await descendantsFor(subagents, payload.sessionId, scope);
      const rest = await next();
      const running = found.filter(
        (child) => subagents.isActive?.(child.id) ?? true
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
      const running = subagents.activeDescendants(sessionId);
      for (const child of running) {
        try {
          await subagents.cancel(child.id, "session archived");
        } catch (error: unknown) {
          // One child refusing its cancel must not keep its siblings running for an archived parent.
          log.warn(
            `subagent: cancelling "${child.id}" for an archived Session failed: ${String(error)}`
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
