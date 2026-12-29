/**
 * @module shared/tasks/activity
 * @description What a running task shows: it works, a tool of it runs, or it is silent.
 */

/**
 * @description What a running task shows: it works, a tool of it runs, or it is silent.
 * @summary `since` is the start of the tool while one runs, else the time of the last
 * activity; `tool` names the oldest tool that has not answered yet.
 * @interface TaskActivity
 * @category Tasks
 */
export interface TaskActivity {
  state: "active" | "tool" | "silent";
  /** Since when. */
  since: number;
  tool?: string;
}

/**
 * @description The state of one running task, from the clock and what the program holds in memory
 * @summary A tool that did not answer yet makes it `tool`, the oldest one, with its name and
 * its start. Without one it is `silent` when no activity moved for `silentAfterMs` or more,
 * else `active`; both since the last activity.
 * @param {{ now: number; lastActivityAt: number; silentAfterMs: number; tools: readonly { name: string; since: number }[] }} input - the clock, the last activity, the silence limit and the tools still at work.
 * @returns {TaskActivity} the state of the task.
 * @function activityState
 * @category Tasks
 */
export function activityState(input: {
  now: number;
  lastActivityAt: number;
  silentAfterMs: number;
  tools: readonly { name: string; since: number }[];
}): TaskActivity {
  let oldest: { name: string; since: number } | undefined;
  for (const tool of input.tools) {
    if (!oldest || tool.since < oldest.since) oldest = tool;
  }
  if (oldest) return { state: "tool", since: oldest.since, tool: oldest.name };
  if (input.now - input.lastActivityAt >= input.silentAfterMs) {
    return { state: "silent", since: input.lastActivityAt };
  }
  return { state: "active", since: input.lastActivityAt };
}
