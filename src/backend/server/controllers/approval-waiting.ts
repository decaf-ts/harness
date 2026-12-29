/**
 * @module harness/server/controllers/approval-waiting
 * @description Adds whether a tool approval of the conversation of a task waits for a person and how many messages wait for a stopped agent.
 */
import { Service } from "@decaf-ts/core";
import type { InteractionService } from "../../core/interaction/InteractionService";
import type { TaskFlowService } from "../../core/task/TaskFlowService";
import type { TaskView } from "../../core/task/types";

/**
 * @description Adds whether a tool approval of the conversation of the task waits for a person
 * @summary True only when the task has a `sessionId` and `InteractionService.answerable` lists
 * one approval for that conversation. For a task with `stoppedBy`, fills `held` with
 * `TaskFlowService.heldOf`, the messages that wait for the agent.
 * @param {TaskView} task - task projection to stamp.
 * @return {Promise<TaskView>} the task with `approvalWaiting` and, when stopped, `held` filled.
 * @function withApprovalWaiting
 * @category Tasks
 */
export async function withApprovalWaiting(task: TaskView): Promise<TaskView> {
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
  if (!task.stoppedBy) {
    const activity = activityOf(task.id);
    return { ...task, approvalWaiting: waiting, ...activity };
  }
  let held = 0;
  try {
    held = await Service.get<TaskFlowService>("harness-task-flow").heldOf(
      task.id
    );
  } catch {
    // A flow that is off leaves nothing held.
  }
  return { ...task, approvalWaiting: waiting, held, ...activityOf(task.id) };
}

/** The activity memory of the task flow, empty when the flow is off. */
function activityOf(taskId: string): {
  lastActivityAt?: number;
  reserve?: { provider: string; model: string };
} {
  try {
    return Service.get<TaskFlowService>("harness-task-flow").activityOf(
      taskId
    );
  } catch {
    return {};
  }
}
