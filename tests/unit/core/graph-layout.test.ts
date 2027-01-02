import { computeLayers, layoutGraph } from "../../../plugins/core/src/ui/undrawn/graph-layout";
import type { TaskGraphView } from "../../../plugins/core/src/ui/api/types/tasks";
import { describe, expect, it } from "vitest";

function view(
  nodes: TaskGraphView["nodes"],
  edges: TaskGraphView["edges"] = []
): TaskGraphView {
  return {
    nodes,
    edges,
    order: nodes.map((node) => node.id),
    critical: [],
  };
}

describe("computeLayers", () => {
  it("by priority, inside a layer only", () => {
    const graph = view(
      [
        { id: "a", title: "A", status: "todo", priority: "low" },
        { id: "b", title: "B", status: "todo", priority: "critical" },
        { id: "c", title: "C", status: "todo" },
        { id: "d", title: "D", status: "todo", priority: "high" },
        { id: "e", title: "E", status: "todo", priority: "medium" },
        { id: "f", title: "F", status: "todo", priority: "high" },
        { id: "g", title: "G", status: "todo", priority: "critical" },
      ],
      [{ id: "a->g", from: "a", to: "g", kind: "depends" }]
    );
    expect(computeLayers(graph)).toEqual([
      ["a", "b", "c", "d", "e", "f"],
      ["g"],
    ]);
    expect(computeLayers(graph, "order")).toEqual([
      ["a", "b", "c", "d", "e", "f"],
      ["g"],
    ]);
    expect(computeLayers(graph, "priority")).toEqual([
      ["b", "d", "f", "e", "a", "c"],
      ["g"],
    ]);
    const layout = layoutGraph(graph, "priority");
    expect(layout.layers).toEqual([
      ["b", "d", "f", "e", "a", "c"],
      ["g"],
    ]);
    expect(layout.nodes.find((node) => node.id === "g")?.layer).toBe(1);
    expect(layout.nodes.find((node) => node.id === "a")?.layer).toBe(0);
    expect(layout.nodes.filter((node) => node.layer === 0).map((node) => node.id)).toEqual([
      "b",
      "d",
      "f",
      "e",
      "a",
      "c",
    ]);
  });
});
