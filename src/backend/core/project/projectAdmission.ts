import { Logging } from "@decaf-ts/logging";
import type { MaybeContextualArg } from "@decaf-ts/core";
import {
  DELEGATED_SESSION_ORIGINS,
  type Session,
} from "../../../shared/session/models";
import {
  PROVIDER_CALL_CHANNEL,
  type ProviderCallPayload,
} from "../agent/AgentLoopService";
import type { EventBus } from "../events/EventBus";
import type { SessionLogService } from "../session/SessionLogService";
import { ProjectPausedError } from "./errors";
import type { ProjectService } from "./ProjectService";

const log = Logging.for("HarnessProjectAdmission");

/**
 * @description Collaborators of the project admission listener
 * @interface ProjectAdmissionDependencies
 * @category Projects
 */
export interface ProjectAdmissionDependencies {
  /** The one owner of whether a project starts nothing now. */
  projects: Pick<ProjectService, "stopped">;
  /** Reads the header of the conversation before its first provider call. */
  sessions: Pick<SessionLogService, "getSession">;
}

/**
 * @description Refuse the first provider call of a turn in a stopped project
 * @summary A `parallel` listener of `agent/provider-call`. It acts only on the
 * first call of a turn (the last `turnId` seen for each conversation) of a
 * conversation with no `taskId`, no `orchestration` and no delegated `origin`,
 * with a parent or without. A stopped scope throws
 * {@link ProjectPausedError}; a failure while reading logs a warning and the
 * call goes on. Returns the disposer of the listener.
 * @param {EventBus} bus - the event bus.
 * @param {ProjectAdmissionDependencies} deps - the project service and the session log.
 * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
 * @returns {function(): void} stops listening.
 * @function registerProjectAdmission
 * @category Projects
 */
export function registerProjectAdmission(
  bus: EventBus,
  deps: ProjectAdmissionDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  const lastTurn = new Map<string, string>();
  const handler = async (payload: ProviderCallPayload): Promise<void> => {
    const sessionId = payload?.sessionId;
    if (!sessionId) return;
    if (lastTurn.get(sessionId) === payload.turnId) return;
    lastTurn.set(sessionId, payload.turnId);
    let session: Session | undefined;
    let stop: Awaited<ReturnType<ProjectService["stopped"]>>;
    try {
      session = await deps.sessions.getSession(sessionId, ...args);
      if (!session) return;
      if (
        session.taskId ||
        session.orchestration ||
        DELEGATED_SESSION_ORIGINS.has(session.origin ?? "")
      ) {
        return;
      }
      stop = await deps.projects.stopped(
        {
          ...(session.projectId ? { projectId: session.projectId } : {}),
          ...(session.workspaceId ? { workspaceId: session.workspaceId } : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      log.warn("The project check failed; the model call goes on", {
        sessionId,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    if (stop) throw new ProjectPausedError(stop);
  };
  return bus.register(PROVIDER_CALL_CHANNEL, "parallel", handler, ...args);
}
