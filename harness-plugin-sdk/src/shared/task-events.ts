/**
 * @module harness-plugin-sdk/shared/task-events
 * @description Pure helpers over the task events announced by the task store.
 * @summary Framework-free: no Node, Nest or Angular import. The harness
 * re-exports these helpers from `@decaf-ts/harness/shared`; a plugin reaches
 * them through `@decaf-ts/harness-plugin-sdk/shared`.
 */

/**
 * @description Whether an event says a card just began waiting for the person
 * @summary True when the card waits for the person now, and either its status
 * differs from the previous one or it did not wait for the person before. A
 * code card that moves to `in_review` runs its checks, then waits for the
 * reviewer, and only then waits for the person, all inside the same status, so
 * this is the moment that counts.
 * @param {{ task: { status: string; waiting?: { who?: string } }; from?: { status: string; waitingWho?: string } }} event - the task event to read.
 * @returns {boolean} `true` when the card began waiting for the person.
 * @function beganToWaitForPerson
 * @category Tasks
 */
export function beganToWaitForPerson(event: {
  task: { status: string; waiting?: { who?: string } };
  from?: { status: string; waitingWho?: string };
}): boolean {
  if (!event?.task || event.task.waiting?.who !== "person") return false;
  const from = event.from;
  if (!from) return false;
  return from.status !== event.task.status || from.waitingWho !== "person";
}
