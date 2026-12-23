import {
  sessionEventTypes,
  type SessionEventTypeRegistry,
} from "../../../shared/session/models";
import type { InteractionKind, InteractionSnapshot, InteractionStatus } from "../interaction/types";

export const INTERACTION_LIVE_CHANNEL = "interaction/event";

export const INTERACTION_QUESTION_EVENT = "interaction/question";
export const INTERACTION_APPROVAL_EVENT = "interaction/approval";
export const INTERACTION_ANSWER_EVENT = "interaction/answer";
export const INTERACTION_DECISION_EVENT = "interaction/decision";
export const INTERACTION_CANCELLED_EVENT = "interaction/cancelled";
export const PERMISSION_PRESET_EVENT = "permission/preset";
export const PERMISSION_PRESET_CHANNEL = "permission-presets/changed";

export interface InteractionLiveFrame {
  type: string;
  sessionId: string;
  interaction: InteractionSnapshot;
}

export interface PermissionPresetLiveFrame {
  sessionId: string;
  preset: string;
  sandbox: string;
  approval: string;
  updatedAt: number;
}

export function interactionEventType(
  kind: InteractionKind,
  status: InteractionStatus
): string {
  if (status === "cancelled") return INTERACTION_CANCELLED_EVENT;
  if (kind === "approval") {
    return status === "pending"
      ? INTERACTION_APPROVAL_EVENT
      : INTERACTION_DECISION_EVENT;
  }
  return status === "pending"
    ? INTERACTION_QUESTION_EVENT
    : INTERACTION_ANSWER_EVENT;
}

export function toInteractionSseFrame(frame: InteractionLiveFrame): {
  id: string;
  type: string;
  data: Record<string, unknown>;
} {
  return {
    id: `${frame.type}:${frame.interaction.id}:${frame.interaction.status}:${frame.interaction.updatedAt}`,
    type: frame.type,
    data: {
      sessionId: frame.sessionId,
      interaction: frame.interaction,
    },
  };
}

export function registerInteractionEventTypes(
  registry: SessionEventTypeRegistry = sessionEventTypes
): () => void {
  const disposers = [
    INTERACTION_QUESTION_EVENT,
    INTERACTION_APPROVAL_EVENT,
    INTERACTION_ANSWER_EVENT,
    INTERACTION_DECISION_EVENT,
    INTERACTION_CANCELLED_EVENT,
    PERMISSION_PRESET_EVENT,
  ].map((type) =>
    registry.register({
      type,
      description: `Harness interaction event "${type}"; durable and replayable`,
    })
  );
  return () => {
    for (const dispose of disposers.reverse()) dispose();
  };
}
