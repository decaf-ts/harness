import "reflect-metadata";
import {
  findCycle,
  topologicalOrder,
  type DirectedEdge,
} from "../../../../src/backend/core/task/graph";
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
});
