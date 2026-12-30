/**
 * @module harness-agents/ui/helpers/team-state
 * @description Who of the team is at work and on what, from the tasks of the orchestration.
 */
import type { TaskView } from "@decaf-ts/harness-core/ui/common";

/**
 * @description One agent of the team and what it does now
 * @summary `works` when a task of it is `in_progress` with activity or it
 * reviews (`in_review` waiting on `reviewer` for this agent); `waits` when a
 * task of it is `in_review` or `blocked`, or `in_progress` with no activity;
 * else `rests`. Of several tasks in the same state, the one changed last.
 * @interface AgentAtWork
 * @category Harness UI
 */
export interface AgentAtWork {
  agentId: string;
  state: "works" | "waits" | "rests";
  task?: { id: string; title: string };
  why?: string;
  lastActivityAt?: number;
}

const later = (left: TaskView, right: TaskView): number =>
  (right.updatedAt ?? 0) - (left.updatedAt ?? 0) ||
  (right.lastActivityAt ?? 0) - (left.lastActivityAt ?? 0) ||
  (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);

function brief(task: TaskView): { task: { id: string; title: string } } {
  return { task: { id: task.id, title: task.title } };
}

function ofAgent(tasks: readonly TaskView[], agentId: string): TaskView[] {
  return tasks.filter((task) => task.agentProfileId === agentId);
}

function leadState(
  tasks: readonly TaskView[],
  leadAgentId: string,
  leadRunning: boolean
): AgentAtWork {
  const mains = tasks
    .filter(
      (task) =>
        !task.parentId &&
        (!task.agentProfileId || task.agentProfileId === leadAgentId)
    )
    .sort(
      (left, right) =>
        (right.createdAt ?? 0) - (left.createdAt ?? 0) || later(left, right)
    );
  const main = mains[0];
  if (leadRunning) {
    return { agentId: leadAgentId, state: "works", ...(main ? brief(main) : {}) };
  }
  if (main && main.status !== "done" && main.status !== "cancelled") {
    return {
      agentId: leadAgentId,
      state: "waits",
      ...brief(main),
      ...(main.waiting?.why ? { why: main.waiting.why } : {}),
    };
  }
  return { agentId: leadAgentId, state: "rests" };
}

/**
 * @description The state of each agent of the team, the lead first and then the order given
 * @summary An agent in two places of the tree has one line. The lead works
 * while its conversation has a turn running, waits while its main task is open
 * and else rests; every other agent is judged by its tasks: works first,
 * then waits, then rests.
 * @param {object} input - the tasks of the orchestration, the agents of the tree, the lead and whether its conversation runs.
 * @param {readonly TaskView[]} input.tasks - tasks of the orchestration (`HarnessUiApi.board`).
 * @param {readonly string[]} input.members - agent ids of the tree, in the order of the tree.
 * @param {string} input.leadAgentId - agent profile id of the lead.
 * @param {boolean} input.leadRunning - whether a turn of the lead conversation is running.
 * @return {AgentAtWork[]} one line for each agent, the lead first.
 * @function agentStates
 * @category Harness UI
 */
export function agentStates(input: {
  tasks: readonly TaskView[];
  members: readonly string[];
  leadAgentId: string;
  leadRunning: boolean;
}): AgentAtWork[] {
  const { tasks, members, leadAgentId, leadRunning } = input;
  const seen = new Set<string>([leadAgentId]);
  const order = [leadAgentId];
  for (const id of members) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    order.push(id);
  }
  return order.map((agentId) => {
    if (agentId === leadAgentId) {
      return leadState(tasks, leadAgentId, leadRunning);
    }
    const own = ofAgent(tasks, agentId);
    const active = own
      .filter(
        (task) =>
          task.status === "in_progress" && task.lastActivityAt !== undefined
      )
      .sort(later)[0];
    const reviewing =
      active ??
      tasks
        .filter(
          (task) =>
            task.status === "in_review" &&
            task.waiting?.on === "reviewer" &&
            task.waiting?.who === agentId
        )
        .sort(later)[0];
    const working = active ?? reviewing;
    if (working) {
      return {
        agentId,
        state: "works",
        ...brief(working),
        ...(working.lastActivityAt !== undefined
          ? { lastActivityAt: working.lastActivityAt }
          : {}),
      };
    }
    const waiting = own
      .filter(
        (task) =>
          task.status === "in_review" ||
          task.status === "blocked" ||
          (task.status === "in_progress" && task.lastActivityAt === undefined)
      )
      .sort(later)[0];
    if (waiting) {
      return {
        agentId,
        state: "waits",
        ...brief(waiting),
        ...(waiting.waiting?.why ? { why: waiting.waiting.why } : {}),
      };
    }
    return { agentId, state: "rests" };
  });
}

/**
 * @description A moment said from now in the present language
 * @summary Written with `Intl.RelativeTimeFormat`; the closest of seconds,
 * minutes, hours and days. A different language writes it again.
 * @param {number} at - epoch milliseconds to say.
 * @param {string} [language] - the language of the interface.
 * @param {number} [now] - the current moment, for the difference.
 * @return {string} for example `2 minutes ago`.
 * @function relativeTime
 * @category Harness UI
 */
export function relativeTime(
  at: number,
  language?: string,
  now: number = Date.now()
): string {
  const format = new Intl.RelativeTimeFormat(language || undefined, {
    numeric: "auto",
  });
  const seconds = Math.round((at - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(seconds, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return format.format(hours, "hour");
  return format.format(Math.round(hours / 24), "day");
}
