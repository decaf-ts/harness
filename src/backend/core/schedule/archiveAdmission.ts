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
import type { ScheduleService } from "./ScheduleService";
import type { ScheduleView } from "./types";

const log = Logging.for("HarnessScheduleArchive");
const ACTIVE_SCHEDULES_KEY = "schedule:active-targets";

/** Active schedules whose target is the given session (session or reserved new_once). */
function activeSessionSchedules(
  schedules: Pick<ScheduleService, "list">,
  sessionId: string
): Promise<ScheduleView[]> {
  return schedules.list({ active: true }).then((rows) =>
    rows.filter(
      (row) =>
        row.active &&
        row.target.kind !== "new" &&
        row.targetSessionId === sessionId
    )
  );
}

/** Active schedules grouped by target session, built once per activity scope. */
function activeSchedulesByTarget(
  schedules: Pick<ScheduleService, "list">,
  scope: WorkspaceActivityScope
): Promise<Map<string, ScheduleView[]>> {
  const existing = scope.cache.get(ACTIVE_SCHEDULES_KEY) as
    | Promise<Map<string, ScheduleView[]>>
    | undefined;
  if (existing) return existing;
  const pending = schedules
    .list({ active: true })
    .then((rows) => {
      const byTarget = new Map<string, ScheduleView[]>();
      for (const row of rows) {
        if (
          !row.active ||
          row.target.kind === "new" ||
          !row.targetSessionId
        ) {
          continue;
        }
        const list = byTarget.get(row.targetSessionId) ?? [];
        list.push(row);
        byTarget.set(row.targetSessionId, list);
      }
      return byTarget;
    })
    .catch((error: unknown) => {
      scope.cache.delete(ACTIVE_SCHEDULES_KEY);
      throw error;
    });
  scope.cache.set(ACTIVE_SCHEDULES_KEY, pending);
  return pending;
}

/**
 * @description Answer archive admission and stop requests for a session's schedules
 * @summary Reports the active schedules that deliver into the session as the
 * `schedule` family on `workspace/session-activity`, and deletes those rows on
 * `workspace/session-stop` so an archived session is not left with armed
 * reminders. Both listeners live until the returned disposer runs.
 * @param {EventBus} bus - event bus carrying the workspace session channels.
 * @param {Pick<ScheduleService, "list" | "delete">} schedules - schedule service that lists and deletes rows.
 * @return {function(): void} disposer that removes both registrations.
 * @function registerScheduleArchiveAdmission
 * @category Schedule
 */
export function registerScheduleArchiveAdmission(
  bus: Pick<EventBus, "register">,
  schedules: Pick<ScheduleService, "list" | "delete">
): () => void {
  const disposeActivity = bus.register<WorkspaceActivityPayload>(
    WORKSPACE_SESSION_ACTIVITY_CHANNEL,
    "waterfall",
    async (payload, next) => {
      const scope: WorkspaceActivityScope = payload.scope ?? {
        cache: new Map(),
      };
      const active =
        (await activeSchedulesByTarget(schedules, scope)).get(
          payload.sessionId
        ) ?? [];
      const rest = await next();
      if (active.length === 0) return rest;
      const own: WorkspaceSessionActivity = {
        kind: "schedule",
        items: active.map((row) => ({ id: row.id, label: row.title })),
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
      const active = await activeSessionSchedules(schedules, sessionId);
      for (const row of active) {
        try {
          await schedules.delete(row.id);
        } catch (error: unknown) {
          // One row refusing deletion must not keep the session's other reminders armed.
          log.warn(
            `schedule: deleting "${row.id}" for an archived Session failed: ${String(error)}`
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
