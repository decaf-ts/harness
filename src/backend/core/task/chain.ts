import type { TaskMessageView, TaskView } from "./types";

/**
 * @description The limits of one chain of requests
 * @interface ChainLimits
 * @category Tasks
 */
export interface ChainLimits {
  /** How many agents may be asked, one by the other, from one message. */
  depth: number;
  /** Talks created since the last finished task. */
  requests: number;
  /** Reports of talks since the last finished task. */
  turns: number;
  /** Reports of every task of the chain. */
  total: number;
  /** Talks that failed in a row. */
  failures: number;
}

/**
 * @description What one chain of requests already did, counted from its stored rows
 * @interface ChainCount
 * @category Tasks
 */
export interface ChainCount {
  requests: number;
  turns: number;
  total: number;
  failures: number;
}

/**
 * @description Count what one chain of requests already did
 * @summary `progress` is the greatest `doneAt` of a task that is not a talk and is `done`
 * (its `updatedAt` when it has none, 0 when there is none). `requests` counts the talks
 * created after it; `turns` the reports of talks after it; `total` every report of every
 * task of the chain. `failures` walks the ended tasks from the newest by `updatedAt`: a talk
 * with `endedBy: "failed"` counts, up to the first talk that ended well; a task that is no
 * talk and a talk that was stopped are passed over.
 * @param {readonly TaskView[]} tasks - the tasks of the chain.
 * @param {readonly TaskMessageView[]} reports - rows `report` of these tasks.
 * @returns {ChainCount} the counts of the chain.
 * @function countChain
 * @category Tasks
 */
export function countChain(
  tasks: readonly TaskView[],
  reports: readonly TaskMessageView[]
): ChainCount {
  let progress = 0;
  for (const task of tasks) {
    if ((task.kind ?? "work") === "talk") continue;
    if (task.status !== "done") continue;
    const at = task.doneAt ?? task.updatedAt;
    if (at > progress) progress = at;
  }
  const byId = new Map(tasks.map((task) => [task.id, task]));
  let requests = 0;
  for (const task of tasks) {
    if ((task.kind ?? "work") !== "talk") continue;
    if (task.createdAt > progress) requests += 1;
  }
  let turns = 0;
  let total = 0;
  for (const row of reports) {
    if (row.kind !== "report") continue;
    const task = byId.get(row.taskId);
    if (!task) continue;
    total += 1;
    if ((task.kind ?? "work") === "talk" && row.createdAt > progress) {
      turns += 1;
    }
  }
  let failures = 0;
  const ended = tasks
    .filter((task) => task.status === "done" || task.status === "cancelled")
    .sort(
      (left, right) =>
        right.updatedAt - left.updatedAt ||
        (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
    );
  for (const task of ended) {
    if ((task.kind ?? "work") !== "talk") continue;
    if (task.endedBy === "stopped") continue;
    if (task.endedBy === "failed") {
      failures += 1;
      continue;
    }
    break;
  }
  return { requests, turns, total, failures };
}

/**
 * @description The reason why a request, or a plan, is refused; `undefined` when it is not
 * @summary The tests are read in one order: depth (talk and code), turns in all (every
 * request and plan), failures in a row (talk and code), requests without a finished task
 * (talk) and turns without a finished task (talk). Each text carries the limit.
 * @param {"talk" | "code" | "plan"} what - the request being made.
 * @param {number} depth - how many agents were asked, one by the other, up to the new one.
 * @param {ChainCount} count - the counts of the chain before the request.
 * @param {ChainLimits} limits - the limits that hold now.
 * @returns {string | undefined} the text to give the agent, or `undefined` to go on.
 * @function chainStop
 * @category Tasks
 */
export function chainStop(
  what: "talk" | "code" | "plan",
  depth: number,
  count: ChainCount,
  limits: ChainLimits
): string | undefined {
  const asking = what === "talk" || what === "code";
  if (asking && depth > limits.depth) {
    return `This is agent ${depth} of a line of requests, and the limit is ${limits.depth}. Do it yourself, or answer with what is missing.`;
  }
  if (count.total >= limits.total) {
    return `This request already took ${limits.total} turns, the most it may take. Give the person what you have and ask whether to go on.`;
  }
  if (asking && count.failures >= limits.failures) {
    return `The last ${limits.failures} requests failed. Tell the person what failed and ask how to go on.`;
  }
  if (what === "talk" && count.requests >= limits.requests) {
    return `You and the agents below made ${limits.requests} requests and finished no task. Give the person what you have and ask whether to go on.`;
  }
  if (what === "talk" && count.turns >= limits.turns) {
    return `You and the agents below took ${limits.turns} turns and finished no task. Give the person what you have and ask whether to go on.`;
  }
  return undefined;
}
