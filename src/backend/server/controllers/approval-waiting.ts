/**
 * @module harness/server/controllers/approval-waiting
 * @description Adds whether a tool approval of the conversation of a task waits for a person.
 */
import { Service } from "@decaf-ts/core";
import type { InteractionService } from "../../core/interaction/InteractionService";
import type { TaskView } from "../../core/task/types";

/**
 * @description Adds whether a tool approval of the conversation of the task waits for a person
 * @summary True only when the task has a `sessionId` and `InteractionService.answerable` lists
 * one approval for that conversation.
 * @param {TaskView} task - task projection to stamp.
 * @return {TaskView} the task with `approvalWaiting` filled.
 * @function withApprovalWaiting
 * @category Tasks
 */
export function withApprovalWaiting(task: TaskView): TaskView {
  if (!task.sessionId) return { ...task, approvalWaiting: false };
  let waiting: boolean;
  try {
    waiting = Service.get<InteractionService>("harness-interactions")
      .answerable(task.sessionId)
      .some((item) => item.kind === "approval");
  } catch {
    waiting = false;
  }
  return { ...task, approvalWaiting: waiting };
}
