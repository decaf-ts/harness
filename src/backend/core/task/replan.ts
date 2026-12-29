import { createHash } from "node:crypto";
import type { TaskPriority, TaskView } from "./types";

/**
 * @description One task of a plan proposed again by the lead or by the person
 * @summary `id` names the present subtask it speaks of; without it a present
 * subtask with the same title is taken, else a new one is made. `needs` are
 * titles of other tasks of the list, or of a task that is kept.
 * @interface PlanTask
 * @category Tasks
 */
export interface PlanTask {
  /** Task it speaks of. Absent: the present one with the same title, else a new one. */
  id?: string;
  title: string;
  /** Id of an agent profile. */
  agentProfileId?: string;
  description?: string;
  acceptance?: string[];
  kind?: "code" | "work";
  writes?: string[];
  priority?: TaskPriority;
  estimateMinutes?: number;
  /** Titles of other tasks of the list, or of a task that is kept. */
  needs?: string[];
}

/**
 * @description What changing a plan of subtasks would do
 * @interface PlanDiff
 * @category Tasks
 */
export interface PlanDiff {
  add: PlanTask[];
  /** Only the fields that differ. */
  change: {
    id: string;
    title: string;
    before: Partial<PlanTask>;
    after: Partial<PlanTask>;
  }[];
  cancel: { id: string; title: string }[];
  /** Ids that stay as they are. */
  keep: string[];
  token: string;
}

/**
 * @description One present subtask as the difference reads it
 * @summary The view of the task with the titles of its needs and whether it
 * has subtasks of its own, which `TaskView` does not carry.
 * @interface PlanCurrent
 * @category Tasks
 */
export type PlanCurrent = TaskView & {
  needs: string[];
  /** True when the task has subtasks of its own, at any status. */
  hasSubtasks?: boolean;
};

/** Fields of a plan task that a change compares, in a fixed order. */
const COMPARED_FIELDS = [
  "title",
  "agentProfileId",
  "description",
  "acceptance",
  "kind",
  "writes",
  "priority",
  "estimateMinutes",
  "needs",
] as const satisfies readonly (keyof PlanTask)[];

function ended(status: string): boolean {
  return status === "done" || status === "cancelled";
}

/** A task that stays as it is, whatever the proposal says of it. */
function locked(row: PlanCurrent): boolean {
  return (
    ended(row.status) ||
    Boolean(row.runId) ||
    Boolean(row.holder) ||
    row.hasSubtasks === true ||
    row.status === "in_progress" ||
    row.status === "in_review"
  );
}

function normalized(
  field: (typeof COMPARED_FIELDS)[number],
  value: unknown
): unknown {
  if (field === "acceptance") return Array.isArray(value) ? value : [];
  if (field === "kind") return value === "code" || value === "work" ? value : "work";
  if (field === "needs") {
    const titles = Array.isArray(value) ? value.map((item) => String(item)) : [];
    return [...titles].sort();
  }
  return value;
}

function sameValue(
  field: (typeof COMPARED_FIELDS)[number],
  left: unknown,
  right: unknown
): boolean {
  const a = normalized(field, left);
  const b = normalized(field, right);
  return JSON.stringify(a) === JSON.stringify(b);
}

function currentValue(row: PlanCurrent, field: (typeof COMPARED_FIELDS)[number]): unknown {
  if (field === "writes") return row.writeScopes;
  return (row as unknown as Record<string, unknown>)[field];
}

function tokenOf(current: readonly PlanCurrent[]): string {
  const rows = [...current]
    .sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    )
    .map((row) => [
      row.id,
      row.revision ?? 0,
      [...row.needs].sort(),
    ]);
  return createHash("sha1").update(JSON.stringify(rows)).digest("hex");
}

function sameTitle(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/**
 * @description The difference between the present subtasks and a proposed plan
 * @summary A subtask that ended, has a run or a holder, has subtasks of its own,
 * or is in progress or in review is kept whatever the proposal says of it; a
 * proposal that leaves it out keeps it. Any other one that the proposal names
 * and changes is in `change`, with only the fields that differ (an absent field
 * keeps what it was); one that stays equal is in `keep`; one left out is in
 * `cancel`. A proposal item that names no present task is in `add`. The
 * `token` is the SHA-1 of the ids, the revisions and the needs of `current`,
 * sorted by id, so a change of the needs changes it.
 * @param {(TaskView & { needs: string[] })[]} current - the direct subtasks, without the cancelled ones, with the titles of their needs.
 * @param {PlanTask[]} proposed - the plan proposed.
 * @returns {PlanDiff} what applying the proposal would do, and the token.
 * @function diffPlan
 * @category Tasks
 */
export function diffPlan(
  current: (TaskView & { needs: string[] })[],
  proposed: PlanTask[]
): PlanDiff {
  const rows = current as PlanCurrent[];
  const keep: string[] = [];
  const change: PlanDiff["change"] = [];
  const cancel: PlanDiff["cancel"] = [];
  const add: PlanTask[] = [];
  const matched = new Set<string>();
  for (const item of proposed) {
    const match = item.id
      ? rows.find((row) => row.id === item.id)
      : rows.find((row) => sameTitle(row.title, item.title));
    if (!match) {
      add.push(item);
      continue;
    }
    matched.add(match.id);
    if (locked(match)) {
      keep.push(match.id);
      continue;
    }
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const field of COMPARED_FIELDS) {
      const given = (item as unknown as Record<string, unknown>)[field];
      if (field !== "title" && given === undefined) continue;
      const was = currentValue(match, field);
      const next =
        field === "writes"
          ? item.writes
          : field === "needs"
            ? item.needs ?? was
            : given;
      if (!sameValue(field, was, next)) {
        before[field] = was;
        after[field] = next;
      }
    }
    if (Object.keys(after).length) {
      change.push({
        id: match.id,
        title: typeof after.title === "string" ? after.title : match.title,
        before: before as Partial<PlanTask>,
        after: after as Partial<PlanTask>,
      });
    } else {
      keep.push(match.id);
    }
  }
  for (const row of rows) {
    if (matched.has(row.id)) continue;
    if (locked(row)) {
      keep.push(row.id);
    } else {
      cancel.push({ id: row.id, title: row.title });
    }
  }
  keep.sort();
  return { add, change, cancel, keep, token: tokenOf(rows) };
}
