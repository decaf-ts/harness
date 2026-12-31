import { edgeKey, type WorkflowDocument, type WorkflowEdge } from "./types";

/**
 * @description Which blocks of a workflow may run at the same time
 * @summary Two blocks run together only when they sit in different paths of
 * the same `parallel` block: `together` is true when some parallel has an exit
 * leading to each of them and no exit leading to both. `above` names the
 * parallels whose paths separate a block from others, the nearest first, so
 * the executor counts the blocks at work below each one. A block after a merge
 * that every path reaches has no parallel above it and runs alone; two paths
 * that leave any other kind of block run one after the other.
 * @interface WorkflowPaths
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowPaths {
  /** Whether two blocks are in different paths of the same Parallel. */
  together(a: string, b: string): boolean;
  /** The Parallel blocks above a block whose paths separate it from others, the nearest first. */
  above(id: string): string[];
}

interface ParallelReach {
  id: string;
  /** Number of edges that leave the parallel. */
  exits: number;
  /** For each reachable block, the keys of the exit edges that lead to it. */
  byNode: Map<string, Set<string>>;
  /** Shortest edge count from the parallel to each reachable block. */
  distance: Map<string, number>;
}

/**
 * @description Compute the paths of a workflow document
 * @summary For each `parallel` block `P` and each block `n`, `exits(P, n)` is
 * the set of edges that leave `P` and lead to `n`, in one step or more.
 * `together(a, b)` is true when, for some `P`, both sets have something and
 * nothing in common. `above(n)` lists the `P` whose `exits(P, n)` has
 * something and is not all the edges of `P`, ordered by their distance from
 * `n` and then by their order in the document.
 * @param {WorkflowDocument} document - the workflow document.
 * @return {WorkflowPaths} the path relations of the document.
 * @function pathsOf
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function pathsOf(document: WorkflowDocument): WorkflowPaths {
  const nodes = Array.isArray(document?.nodes) ? document.nodes : [];
  const edges = Array.isArray(document?.edges) ? document.edges : [];
  const ids = new Set(nodes.map((node) => node.id));
  const outgoing = new Map<string, WorkflowEdge[]>();
  for (const edge of edges) {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to)) continue;
    const list = outgoing.get(edge.from) ?? [];
    list.push(edge);
    outgoing.set(edge.from, list);
  }
  const parallels: ParallelReach[] = [];
  for (const node of nodes) {
    if (node?.kind !== "parallel") continue;
    const exitEdges = outgoing.get(node.id) ?? [];
    const byNode = new Map<string, Set<string>>();
    const distance = new Map<string, number>();
    for (const edge of exitEdges) {
      const key = edgeKey(edge);
      const seen = new Set<string>([edge.to]);
      const queue: Array<{ id: string; steps: number }> = [{ id: edge.to, steps: 1 }];
      while (queue.length) {
        const current = queue.shift()!;
        const reached = byNode.get(current.id) ?? new Set<string>();
        reached.add(key);
        byNode.set(current.id, reached);
        const best = distance.get(current.id);
        if (best === undefined || current.steps < best) {
          distance.set(current.id, current.steps);
        }
        for (const next of outgoing.get(current.id) ?? []) {
          if (seen.has(next.to)) continue;
          seen.add(next.to);
          queue.push({ id: next.to, steps: current.steps + 1 });
        }
      }
    }
    parallels.push({ id: node.id, exits: exitEdges.length, byNode, distance });
  }
  const documentOrder = new Map(nodes.map((node, index) => [node.id, index]));
  return {
    together(a: string, b: string): boolean {
      if (a === b) return false;
      for (const reach of parallels) {
        const first = reach.byNode.get(a);
        const second = reach.byNode.get(b);
        if (!first?.size || !second?.size) continue;
        let shares = false;
        for (const key of first) {
          if (second.has(key)) {
            shares = true;
            break;
          }
        }
        if (!shares) return true;
      }
      return false;
    },
    above(id: string): string[] {
      const found: Array<{ id: string; distance: number; order: number }> = [];
      for (const reach of parallels) {
        const reached = reach.byNode.get(id);
        if (!reached?.size) continue;
        if (reached.size >= reach.exits) continue;
        found.push({
          id: reach.id,
          distance: reach.distance.get(id) ?? Number.MAX_SAFE_INTEGER,
          order: documentOrder.get(reach.id) ?? Number.MAX_SAFE_INTEGER,
        });
      }
      found.sort(
        (left, right) => left.distance - right.distance || left.order - right.order
      );
      return found.map((entry) => entry.id);
    },
  };
}
