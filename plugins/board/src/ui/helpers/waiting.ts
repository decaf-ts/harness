/**
 * @module harness-board/ui/helpers/waiting
 * @description What a task waiting for the person means, shared by the page and the notice outside it.
 */
import type { TaskView } from "@decaf-ts/harness-core/ui/common";

/**
 * @description Whether a task waits for the person
 * @summary True when the task waits on the person or for whom it waits is the person.
 * Used by the waiting count of the orchestration bar and by the notice shown while the
 * page is not in front.
 * @param {TaskView} task - the task.
 * @return {boolean} true when the person has to act.
 * @function waitsForPerson
 */
export function waitsForPerson(task: TaskView): boolean {
  const on = task.waiting?.on;
  return on === "person" || task.waiting?.who === "person";
}
