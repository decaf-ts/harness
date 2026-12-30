import { Logging } from "@decaf-ts/logging";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { agentPausedText } from "../../../shared/agents";
import type { SessionEvent } from "../../../shared/session/models";
import {
  PROVIDER_CALL_CHANNEL,
  type ProviderCallPayload,
} from "../agent/AgentLoopService";
import type { EventBus } from "../events/EventBus";
import type { SessionLogService } from "../session/SessionLogService";
import { AgentPausedError } from "./errors";
import type { AgentProfileService } from "./AgentProfileService";

const log = Logging.for("HarnessAgentPauseAdmission");

/**
 * @description Collaborators of the agent pause admission listener
 * @interface AgentPauseAdmissionDependencies
 * @category Studio
 */
export interface AgentPauseAdmissionDependencies {
  /** Reads the pause and the name of the agent of the conversation. */
  profiles: Pick<AgentProfileService, "getStored">;
  /** Reads the header of the conversation and its last user message. */
  sessions: Pick<SessionLogService, "getSession" | "history">;
}

/**
 * @description Refuse the first provider call of an unasked turn in a paused agent
 * @summary A `parallel` listener of `agent/provider-call`. It acts only on the
 * first call of a turn (the last `turnId` seen for each conversation) of a
 * conversation with `agentProfileId` and with `agentMain` or `orchestration`,
 * whose last `user/message` has `source.kind` `goal`, `schedule` or `webhook`.
 * A paused agent throws {@link AgentPausedError}; a failure while reading logs
 * a warning and the call goes on. Returns the disposer of the listener.
 * @param {EventBus} bus - the event bus.
 * @param {AgentPauseAdmissionDependencies} deps - the profile service and the session log.
 * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
 * @returns {function(): void} stops listening.
 * @function registerAgentPauseAdmission
 * @category Studio
 */
export function registerAgentPauseAdmission(
  bus: EventBus,
  deps: AgentPauseAdmissionDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  const lastTurn = new Map<string, string>();
  const handler = async (payload: ProviderCallPayload): Promise<void> => {
    const sessionId = payload?.sessionId;
    if (!sessionId) return;
    if (lastTurn.get(sessionId) === payload.turnId) return;
    lastTurn.set(sessionId, payload.turnId);
    try {
      const session = await deps.sessions.getSession(sessionId, ...args);
      if (!session?.agentProfileId) return;
      if (!session.agentMain && !session.orchestration) return;
      const events: SessionEvent[] = await deps.sessions.history(
        sessionId,
        ...args
      );
      let last: SessionEvent | undefined;
      for (let index = events.length - 1; index >= 0; index -= 1) {
        if (events[index].type === "user/message") {
          last = events[index];
          break;
        }
      }
      const kind = (
        last?.payload as { source?: { kind?: string } } | undefined
      )?.source?.kind;
      if (kind !== "goal" && kind !== "schedule" && kind !== "webhook") return;
      const view = await deps.profiles.getStored(
        session.agentProfileId,
        ...args
      );
      if (!view?.paused) return;
      throw new AgentPausedError(agentPausedText(view.name, view.paused));
    } catch (error: unknown) {
      if (error instanceof AgentPausedError) throw error;
      log.warn("The agent pause check failed; the model call goes on", {
        sessionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
  return bus.register(PROVIDER_CALL_CHANNEL, "parallel", handler, ...args);
}
