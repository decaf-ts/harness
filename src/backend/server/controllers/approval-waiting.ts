/**
 * @module harness/server/controllers/approval-waiting
 * @description Adds whether a tool approval of the conversation of a task waits for a person and how many messages wait for a stopped agent.
 */
import { Service } from "@decaf-ts/core";
import type { InteractionService } from "../../core/interaction/InteractionService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import type { TaskFlowService } from "../../core/task/TaskFlowService";
import type { TaskView } from "../../core/task/types";

type ModelRef = { provider: string; model: string };

/**
 * @description Adds whether a tool approval of the conversation of the task waits for a person
 * @summary True only when the task has a `sessionId` and `InteractionService.answerable` lists
 * one approval for that conversation. For a task with `stoppedBy`, fills `held` with
 * `TaskFlowService.heldOf`, the messages that wait for the agent. Always fills what the
 * flow remembers of the task (`lastActivityAt`, `reserve`, `activity`, `note`, `noteAt`,
 * `pullRequestNow`), the model that really runs when the task is not ended (or also when it ended and
 * `options.ended` is given), and the model of its agent when it differs from that one.
 * @param {TaskView} task - task projection to stamp.
 * @param {{ ended?: boolean }} [options] - `ended` also fills the model of a task that ended (one task alone).
 * @return {Promise<TaskView>} the task with the memory of the flow and its model.
 * @function withApprovalWaiting
 * @category Tasks
 */
export async function withApprovalWaiting(
  task: TaskView,
  options: { ended?: boolean } = {}
): Promise<TaskView> {
  let waiting: boolean;
  if (!task.sessionId) {
    waiting = false;
  } else {
    try {
      waiting = Service.get<InteractionService>("harness-interactions")
        .answerable(task.sessionId)
        .some((item) => item.kind === "approval");
    } catch {
      waiting = false;
    }
  }
  let held: number | undefined;
  if (task.stoppedBy) {
    try {
      held = await Service.get<TaskFlowService>("harness-task-flow").heldOf(
        task.id
      );
    } catch {
      // A flow that is off leaves nothing held.
      held = 0;
    }
  }
  const memory = activityOf(task.id);
  const pullRequestNow = pullRequestNowOf(task.id);
  const ended = task.status === "done" || task.status === "cancelled";
  let model: ModelRef | undefined;
  if (task.sessionId && (!ended || options.ended)) {
    model = (await modelOfSession(task.sessionId)) ?? memory.model;
  }
  const agentModel =
    model && task.agentProfileId
      ? await agentModelOf(task.agentProfileId, model)
      : undefined;
  const stamped: TaskView = {
    ...task,
    approvalWaiting: waiting,
    ...(held !== undefined ? { held } : {}),
    ...(memory.lastActivityAt !== undefined
      ? { lastActivityAt: memory.lastActivityAt }
      : {}),
    ...(pullRequestNow ? { pullRequestNow } : {}),
    ...(memory.reserve ? { reserve: memory.reserve } : {}),
    ...(memory.activity ? { activity: memory.activity } : {}),
    ...(memory.note
      ? { note: memory.note, noteAt: memory.note.at }
      : {}),
    ...(model ? { model } : {}),
    ...(agentModel ? { agentModel } : {}),
  };
  return stamped;
}

/**
 * @description The model that really ran the last request of a conversation
 * @summary Reads the flow memory, else the log once. Nothing when the flow is off.
 * @param {string} sessionId - the conversation.
 * @return {Promise<{ provider: string; model: string } | undefined>} the provider and model, when known.
 * @function modelOfSession
 * @category Tasks
 */
export async function modelOfSession(
  sessionId: string
): Promise<ModelRef | undefined> {
  try {
    return await Service.get<TaskFlowService>("harness-task-flow").modelOf(
      sessionId
    );
  } catch {
    return undefined;
  }
}

/**
 * @description The model of the agent of a task, only when it differs from the one that runs
 * @param {string} agentProfileId - the agent profile of the task.
 * @param {{ provider: string; model: string }} model - the model that really runs.
 * @return {Promise<{ provider: string; model: string } | undefined>} the agent model when it differs.
 * @function agentModelOf
 * @category Tasks
 */
export async function agentModelOf(
  agentProfileId: string,
  model: ModelRef
): Promise<ModelRef | undefined> {
  try {
    const runtime = await Service.get<AgentProfileService>(
      "harness-agent-profiles"
    ).runtimeForRun(agentProfileId);
    const route = runtime?.route;
    if (
      !route ||
      typeof route.provider !== "string" ||
      typeof route.model !== "string"
    ) {
      return undefined;
    }
    const same =
      route.provider === model.provider && route.model === model.model;
    return same ? undefined : { provider: route.provider, model: route.model };
  } catch {
    return undefined;
  }
}

/** The activity memory of the task flow, empty when the flow is off. */
function activityOf(taskId: string): {
  lastActivityAt?: number;
  reserve?: { provider: string; model: string };
  activity?: TaskView["activity"];
  note?: { text: string; at: number };
  model?: ModelRef;
} {
  try {
    return Service.get<TaskFlowService>("harness-task-flow").activityOf(
      taskId
    );
  } catch {
    return {};
  }
}

/** What the card shows of the pull request of the task now, from the last reading in memory. */
function pullRequestNowOf(taskId: string): TaskView["pullRequestNow"] {
  try {
    return Service.get<TaskFlowService>("harness-task-flow").pullRequestNowOf(
      taskId
    );
  } catch {
    return undefined;
  }
}
