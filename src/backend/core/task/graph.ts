import type { CycleReport, TaskGraphEdge, TaskStatus } from "./types";

/**
 * @description Minimal directed-edge shape used by the graph helpers.
 * @interface DirectedEdge
 * @memberOf module:harness/core/task
 */
export interface DirectedEdge {
  from: string;
  to: string;
}

function adjacency(
  nodes: readonly string[],
  edges: readonly DirectedEdge[]
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const node of nodes) map.set(node, []);
  for (const edge of edges) {
    if (!map.has(edge.from)) map.set(edge.from, []);
    if (!map.has(edge.to)) map.set(edge.to, []);
    map.get(edge.from)!.push(edge.to);
  }
  for (const list of map.values()) list.sort();
  return map;
}

/**
 * @description Detects a directed cycle in a task graph.
 * @summary Runs an iterative depth-first search with three-colour marking and
 * returns the first cycle found as the ordered node path (first node repeated
 * at the end is omitted). A self-edge is reported as a one-node cycle.
 * @param {string[]} nodes - every node id in the graph.
 * @param {DirectedEdge[]} edges - directed edges.
 * @returns {CycleReport} `{ hasCycle, cycle }`.
 * @function findCycle
 * @memberOf module:harness/core/task
 */
export function findCycle(
  nodes: readonly string[],
  edges: readonly DirectedEdge[]
): CycleReport {
  const graph = adjacency(nodes, edges);
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const inStack = new Set<string>();

  const visit = (start: string): string[] | undefined => {
    const frames: Array<{ node: string; index: number }> = [
      { node: start, index: 0 },
    ];
    state.set(start, 1);
    stack.push(start);
    inStack.add(start);
    while (frames.length) {
      const frame = frames[frames.length - 1];
      const neighbours = graph.get(frame.node) ?? [];
      if (frame.index >= neighbours.length) {
        frames.pop();
        stack.pop();
        inStack.delete(frame.node);
        state.set(frame.node, 2);
        continue;
      }
      const next = neighbours[frame.index];
      frame.index += 1;
      const seen = state.get(next) ?? 0;
      if (seen === 1) {
        const from = stack.indexOf(next);
        return stack.slice(from >= 0 ? from : 0);
      }
      if (seen === 0) {
        state.set(next, 1);
        stack.push(next);
        inStack.add(next);
        frames.push({ node: next, index: 0 });
      }
    }
    return undefined;
  };

  for (const node of nodes) {
    if ((state.get(node) ?? 0) === 0) {
      const cycle = visit(node);
      if (cycle) return { hasCycle: true, cycle };
    }
  }
  return { hasCycle: false, cycle: [] };
}

/**
 * @description Produces a deterministic topological order for a DAG.
 * @summary Uses Kahn's algorithm with lexical tie-breaking so repeated runs
 * yield the same order. If the graph contains a cycle the remaining nodes are
 * appended in lexical order; callers that need strictness should call
 * {@link findCycle} first.
 * @param {string[]} nodes - every node id.
 * @param {DirectedEdge[]} edges - directed edges.
 * @returns {string[]} node ids in dependency-first order.
 * @function topologicalOrder
 * @memberOf module:harness/core/task
 */
export function topologicalOrder(
  nodes: readonly string[],
  edges: readonly DirectedEdge[]
): string[] {
  const graph = adjacency(nodes, edges);
  const indegree = new Map<string, number>();
  for (const node of graph.keys()) indegree.set(node, 0);
  for (const edge of edges) {
    if (!graph.has(edge.from) || !graph.has(edge.to)) continue;
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  }
  const ready = [...indegree.entries()]
    .filter(([, degree]) => degree === 0)
    .map(([node]) => node)
    .sort();
  const ordered: string[] = [];
  while (ready.length) {
    const node = ready.shift()!;
    ordered.push(node);
    for (const next of graph.get(node) ?? []) {
      const degree = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, degree);
      if (degree === 0) {
        ready.push(next);
        ready.sort();
      }
    }
  }
  if (ordered.length !== graph.size) {
    const remaining = [...graph.keys()]
      .filter((node) => !ordered.includes(node))
      .sort();
    ordered.push(...remaining);
  }
  return ordered;
}

/** Statuses of a task that ended, left out of the critical path. */
const ENDED_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  "done",
  "cancelled",
]);

function betterChain(
  candidate: readonly string[],
  current: readonly string[],
  byId: ReadonlyMap<
    string,
    { id: string; status: TaskStatus; createdAt: number }
  >
): boolean {
  if (!current.length) return true;
  if (candidate.length !== current.length) {
    return candidate.length > current.length;
  }
  for (let index = candidate.length - 1; index >= 0; index -= 1) {
    const left = byId.get(candidate[index]);
    const right = byId.get(current[index]);
    const leftAt = left?.createdAt ?? 0;
    const rightAt = right?.createdAt ?? 0;
    if (leftAt !== rightAt) return leftAt < rightAt;
    if (candidate[index] !== current[index]) {
      return candidate[index] < current[index];
    }
  }
  return false;
}

/**
 * @description The longest chain of needs among the tasks that did not end
 * @summary Looks only at `depends` edges, which go from a task to its need:
 * the result is in work order, from the first task to be done to the last.
 * Ended tasks are left out. Of two chains of the same length the one whose
 * last task was created first wins, then the lower id. Empty when the longest
 * chain has one task.
 * @param {{ id: string; status: TaskStatus; createdAt: number }[]} nodes - the tasks with their creation time.
 * @param {TaskGraphEdge[]} edges - the graph edges; only `depends` edges are read.
 * @returns {string[]} the ids of the chain in work order, or `[]`.
 * @function criticalPath
 * @memberOf module:harness/core/task
 */
export function criticalPath(
  nodes: { id: string; status: TaskStatus; createdAt: number }[],
  edges: TaskGraphEdge[]
): string[] {
  const active = new Map(
    nodes
      .filter((node) => !ENDED_TASK_STATUSES.has(node.status))
      .map((node) => [node.id, node])
  );
  const needs = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.kind !== "depends") continue;
    if (!active.has(edge.from) || !active.has(edge.to)) continue;
    const list = needs.get(edge.from) ?? [];
    list.push(edge.to);
    needs.set(edge.from, list);
  }
  for (const list of needs.values()) list.sort();
  const memo = new Map<string, string[]>();
  const visiting = new Set<string>();
  const endingAt = (id: string): string[] => {
    const cached = memo.get(id);
    if (cached) return cached;
    if (visiting.has(id)) return [id];
    visiting.add(id);
    let best: string[] = [id];
    for (const needId of needs.get(id) ?? []) {
      const candidate = [...endingAt(needId), id];
      if (betterChain(candidate, best, active)) best = candidate;
    }
    visiting.delete(id);
    memo.set(id, best);
    return best;
  };
  let best: string[] = [];
  for (const id of active.keys()) {
    const candidate = endingAt(id);
    if (betterChain(candidate, best, active)) best = candidate;
  }
  return best.length > 1 ? best : [];
}

/**
 * @description Every task below one task, at any depth, following `parentId`
 * @summary Breadth-first in the order of the supplied list; the root is never
 * included and a repeated id is visited once.
 * @param {readonly T[]} tasks - the tasks to read.
 * @param {string} rootId - the id of the task above.
 * @returns {T[]} the tasks strictly below the root.
 * @function descendantsOf
 * @memberOf module:harness/core/task
 */
export function descendantsOf<T extends { id: string; parentId?: string }>(
  tasks: readonly T[],
  rootId: string
): T[] {
  const children = new Map<string, T[]>();
  for (const task of tasks) {
    if (!task.parentId) continue;
    const list = children.get(task.parentId) ?? [];
    list.push(task);
    children.set(task.parentId, list);
  }
  const out: T[] = [];
  const seen = new Set<string>([rootId]);
  const queue: string[] = [rootId];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const child of children.get(current) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      out.push(child);
      queue.push(child.id);
    }
  }
  return out;
}
