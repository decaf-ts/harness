import { Logging } from "@decaf-ts/logging";
import type { EventBus } from "../../events/EventBus";
import {
  WORKSPACE_SESSION_ACTIVITY_CHANNEL,
  WORKSPACE_SESSION_STOP_CHANNEL,
  type WorkspaceActivityPayload,
} from "../../workspace/WorkspaceRegistry";
import type { WorkspaceSessionActivity } from "../../workspace/types";
import type { HarnessJobService, JobViewLike } from "./job.service";

const log = Logging.for("HarnessJobArchive");

/** Jobs a session owns that have not settled yet. */
async function runningJobs(
  jobs: Pick<HarnessJobService, "list">,
  sessionId: string
): Promise<JobViewLike[]> {
  const listed = await jobs.list(sessionId);
  return listed.filter(
    (job) =>
      job.owner === sessionId &&
      (job.status === "running" || job.status === "stopping")
  );
}

/**
 * @description Answer archive admission and stop requests for the background jobs of a session
 * @summary Registers the `job` family on `workspace/session-activity` (owned
 * running and stopping jobs with their labels) and kills those jobs on
 * `workspace/session-stop` with the reason `session archived`. Both listeners
 * live until the returned disposer runs.
 * @param {EventBus} bus - event bus carrying the workspace session channels.
 * @param {Pick<HarnessJobService, "list" | "kill">} jobs - job service that lists and kills jobs.
 * @return {function(): void} disposer that removes both registrations.
 * @function registerJobArchiveAdmission
 * @category Tools
 */
export function registerJobArchiveAdmission(
  bus: Pick<EventBus, "register">,
  jobs: Pick<HarnessJobService, "list" | "kill">
): () => void {
  const disposeActivity = bus.register<WorkspaceActivityPayload>(
    WORKSPACE_SESSION_ACTIVITY_CHANNEL,
    "waterfall",
    async (payload, next) => {
      const running = await runningJobs(jobs, payload.sessionId);
      const rest = await next();
      if (running.length === 0) return rest;
      const own: WorkspaceSessionActivity = {
        kind: "job",
        items: running.map((job) => ({ id: job.id, label: job.label })),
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
      const running = await runningJobs(jobs, sessionId);
      for (const job of running) {
        try {
          await jobs.kill(job.id, sessionId, "session archived");
        } catch (error: unknown) {
          // One job refusing its kill must not keep the session's other jobs running once it is archived.
          log.warn(
            `jobs: killing "${job.id}" for an archived Session failed: ${String(error)}`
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
