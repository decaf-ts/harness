import type { TeamTaskStatus } from "./types";

export type TeamTaskGraphViolation = "missing" | "duplicate" | "cycle";

export class TeamTaskGraphError extends Error {
  readonly violation: TeamTaskGraphViolation;

  constructor(message: string, violation: TeamTaskGraphViolation) {
    super(message);
    this.name = "TeamTaskGraphError";
    this.violation = violation;
  }
}

export interface GraphTaskLike {
  id: string;
  status: TeamTaskStatus;
  blockedBy: readonly string[];
}

export interface GraphNodeLike {
  id: string;
  blockedBy?: readonly string[];
}

export function assertTaskGraphCandidate(
  current: readonly GraphTaskLike[],
  candidate: GraphTaskLike
): void {
  const tasks = new Map<string, GraphTaskLike>();
  for (const task of current) tasks.set(task.id, task);
  tasks.set(candidate.id, candidate);

  for (const task of tasks.values()) {
    if (task.status === "deleted") continue;
    const seen = new Set<string>();
    for (const blockerId of task.blockedBy) {
      if (blockerId === task.id) {
        throw new TeamTaskGraphError(
          `team task "${task.id}" cannot block itself`,
          "cycle"
        );
      }
      if (seen.has(blockerId)) {
        throw new TeamTaskGraphError(
          `team task "${task.id}" repeats blocker "${blockerId}"`,
          "duplicate"
        );
      }
      const blocker = tasks.get(blockerId);
      if (blocker === undefined || blocker.status === "deleted") {
        throw new TeamTaskGraphError(
          `blocker task "${blockerId}" for "${task.id}" is missing or deleted`,
          "missing"
        );
      }
      seen.add(blockerId);
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) {
      throw new TeamTaskGraphError(
        `task dependency cycle includes "${id}"`,
        "cycle"
      );
    }
    if (visited.has(id)) return;
    const task = tasks.get(id);
    if (task === undefined || task.status === "deleted") return;
    visiting.add(id);
    for (const blockerId of task.blockedBy) visit(blockerId);
    visiting.delete(id);
    visited.add(id);
  };
  for (const task of tasks.values()) visit(task.id);
}

export function assertTeamNodeGraph(
  nodes: readonly GraphNodeLike[]
): void {
  const byId = new Map<string, GraphNodeLike>();
  for (const node of nodes) {
    if (byId.has(node.id)) {
      throw new TeamTaskGraphError(
        `team run repeats node "${node.id}"`,
        "duplicate"
      );
    }
    byId.set(node.id, node);
  }
  for (const node of nodes) {
    const seen = new Set<string>();
    for (const blockerId of node.blockedBy ?? []) {
      if (blockerId === node.id) {
        throw new TeamTaskGraphError(
          `team run node "${node.id}" cannot depend on itself`,
          "cycle"
        );
      }
      if (seen.has(blockerId)) {
        throw new TeamTaskGraphError(
          `team run node "${node.id}" repeats dependency "${blockerId}"`,
          "duplicate"
        );
      }
      if (!byId.has(blockerId)) {
        throw new TeamTaskGraphError(
          `dependency "${blockerId}" for node "${node.id}" is missing`,
          "missing"
        );
      }
      seen.add(blockerId);
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) {
      throw new TeamTaskGraphError(
        `task dependency cycle includes "${id}"`,
        "cycle"
      );
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const blockerId of byId.get(id)?.blockedBy ?? []) visit(blockerId);
    visiting.delete(id);
    visited.add(id);
  };
  for (const node of nodes) visit(node.id);
}

export function topologicalOrder(
  nodes: readonly GraphNodeLike[]
): string[] {
  assertTeamNodeGraph(nodes);
  const byId = new Map<string, GraphNodeLike>();
  for (const node of nodes) byId.set(node.id, node);
  const visited = new Set<string>();
  const order: string[] = [];
  const visit = (id: string): void => {
    if (visited.has(id)) return;
    const node = byId.get(id);
    if (node === undefined) return;
    for (const blockerId of node.blockedBy ?? []) visit(blockerId);
    visited.add(id);
    order.push(id);
  };
  for (const node of nodes) visit(node.id);
  return order;
}
