import "reflect-metadata";
import {
  criticalPath,
  findCycle,
  topologicalOrder,
  type DirectedEdge,
} from "../../../../src/backend/core/task/graph";
import type { TaskGraphEdge, TaskStatus } from "../../../../src/backend/core/task/types";
import { describe, it, expect } from "vitest";

const edges = (...pairs: Array<[string, string]>): DirectedEdge[] =>
  pairs.map(([from, to]) => ({ from, to }));

describe("task graph helpers (unit)", () => {
  describe("findCycle", () => {
    it("reports no cycle for a DAG", () => {
      const nodes = ["a", "b", "c", "d"];
      const report = findCycle(
        nodes,
        edges(["a", "b"], ["b", "c"], ["a", "c"])
      );

      expect(report.hasCycle).toBe(false);
      expect(report.cycle).toEqual([]);
    });

    it("reports a three-node cycle as the ordered node path", () => {
      const report = findCycle(
        ["a", "b", "c"],
        edges(["a", "b"], ["b", "c"], ["c", "a"])
      );

      expect(report.hasCycle).toBe(true);
      expect(report.cycle).toEqual(["a", "b", "c"]);
    });

    it("reports a self-edge as a one-node cycle", () => {
      const report = findCycle(["a", "b"], edges(["a", "a"], ["b", "a"]));

      expect(report.hasCycle).toBe(true);
      expect(report.cycle).toEqual(["a"]);
    });

    it("does not report a cycle for an empty graph", () => {
      expect(findCycle([], [])).toEqual({ hasCycle: false, cycle: [] });
    });
  });

  describe("topologicalOrder", () => {
    it("orders every dependency before its dependent", () => {
      const order = topologicalOrder(
        ["a", "b", "c", "d"],
        edges(["b", "a"], ["c", "a"], ["d", "c"])
      );

      const at = (node: string) => order.indexOf(node);
      expect(at("b")).toBeLessThan(at("a"));
      expect(at("c")).toBeLessThan(at("a"));
      expect(at("d")).toBeLessThan(at("c"));
      expect(order).toHaveLength(4);
    });

    it("is deterministic across repeated runs with lexical tie-breaking", () => {
      const nodes = ["c", "a", "b", "d"];
      const graph = edges(["b", "a"], ["c", "a"], ["d", "c"]);

      const first = topologicalOrder(nodes, graph);
      const second = topologicalOrder([...nodes].reverse(), [...graph].reverse());

      expect(first).toEqual(second);
      expect(first).toEqual(topologicalOrder(nodes, graph));
    });

    it("appends the remaining nodes lexically when the graph has a cycle", () => {
      const order = topologicalOrder(
        ["a", "b", "c"],
        edges(["a", "b"], ["b", "a"], ["b", "c"])
      );

      expect(order).toHaveLength(3);
      expect([...order].sort()).toEqual(["a", "b", "c"]);
    });
  });

  describe("criticalPath", () => {
    const task = (
      id: string,
      status: TaskStatus = "todo",
      createdAt = 0
    ) => ({ id, status, createdAt });
    const depends = (...pairs: Array<[string, string]>): TaskGraphEdge[] =>
      pairs.map(([from, to], index) => ({
        id: `d${index}`,
        from,
        to,
        kind: "depends" as const,
      }));

    it("names a chain in work order, from the need to the task that waits", () => {
      const nodes = [task("a", "todo", 1), task("b", "todo", 2), task("c", "todo", 3)];
      expect(criticalPath(nodes, depends(["a", "b"], ["b", "c"]))).toEqual(["c", "b", "a"]);
    });

    it("takes the longest branch of a diamond and the shared ends", () => {
      const nodes = [
        task("end", "todo", 1),
        task("long-two", "todo", 2),
        task("long-one", "todo", 3),
        task("short", "todo", 4),
        task("start", "todo", 5),
      ];
      const edges = depends(
        ["end", "long-two"],
        ["long-two", "long-one"],
        ["long-one", "start"],
        ["end", "short"],
        ["short", "start"]
      );
      expect(criticalPath(nodes, edges)).toEqual(["start", "long-one", "long-two", "end"]);
    });

    it("breaks a tie by the last task created first, then the lower id", () => {
      const nodes = [
        task("a1", "todo", 1),
        task("a2", "todo", 20),
        task("b1", "todo", 1),
        task("b2", "todo", 10),
        task("c1", "todo", 1),
        task("c2", "todo", 10),
      ];
      const edges = depends(["a2", "a1"], ["b2", "b1"], ["c2", "c1"]);
      expect(criticalPath(nodes, edges)).toEqual(["b1", "b2"]);
    });

    it("leaves ended tasks out, breaking the chain there", () => {
      const nodes = [
        task("a", "todo", 1),
        task("b", "done", 2),
        task("c", "todo", 3),
        task("d", "in_progress", 4),
      ];
      const edges = depends(["a", "b"], ["b", "c"], ["c", "d"]);
      expect(criticalPath(nodes, edges)).toEqual(["d", "c"]);
    });

    it("answers nothing when the longest chain has one task", () => {
      expect(criticalPath([task("a")], [])).toEqual([]);
      expect(criticalPath([task("a"), task("b", "cancelled")], [])).toEqual([]);
    });
  });
});
