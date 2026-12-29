/**
 * @module harness-board/ui/helpers/reason
 * @description The one line that says why a card is where it is.
 */
import type { TaskView } from "@decaf-ts/harness-core/ui/common";

/** Translation key and parameters of the reason of a card. */
export interface TaskReason {
  readonly key: string;
  readonly params: Record<string, string | number>;
}

/**
 * @description Why a card is where it is
 * @summary In this order: messages held by a stop of the person (`reason.held`),
 * stopped by the person (`reason.stoppedPerson`), stopped by the lead
 * (`reason.stoppedAgent`), the why of its waiting (`reason.why`), a done task
 * approved in a round (`reason.approvedRound`, `n` = rounds + 1), a done task
 * with a stored summary (`reason.done`); otherwise `null`.
 * @param {TaskView} task - the card.
 * @return {TaskReason | null} the key and parameters, or `null` when there is no line to draw.
 * @function taskReason
 */
export function taskReason(task: TaskView): TaskReason | null {
  const held = task.held ?? 0;
  if (held > 0) {
    return { key: "harness.board.reason.held", params: { n: held } };
  }
  if (task.stoppedBy === "person") {
    return { key: "harness.board.reason.stoppedPerson", params: {} };
  }
  if (task.stoppedBy === "agent") {
    return { key: "harness.board.reason.stoppedAgent", params: {} };
  }
  if (task.waiting?.why) {
    return {
      key: "harness.board.reason.why",
      params: { why: task.waiting.why },
    };
  }
  const rounds = task.rounds ?? 0;
  if (task.status === "done" && rounds > 0) {
    return {
      key: "harness.board.reason.approvedRound",
      params: { n: rounds + 1 },
    };
  }
  if (task.status === "done" && task.hasSummary) {
    return { key: "harness.board.reason.done", params: {} };
  }
  return null;
}
