import { describe, expect, it } from "vitest";
import { pathsOf } from "../../../../src/backend/core/workflow/paths";
import type {
  WorkflowBlock,
  WorkflowDocument,
} from "../../../../src/backend/core/workflow/types";

function node(id: string, kind: WorkflowBlock["kind"]): WorkflowBlock {
  return { id, kind };
}

function document(nodeList: WorkflowBlock[], pairs: Array<[string, string]>): WorkflowDocument {
  return {
    nodes: nodeList,
    edges: pairs.map(([from, to]) => ({ from, to })),
    entry: nodeList[0]?.id,
  };
}

describe("workflow paths", () => {
  it("tells two paths of one parallel apart, and the parallel from its own blocks", () => {
    const paths = pathsOf(
      document(
        [
          node("trigger", "trigger"),
          node("p", "parallel"),
          node("a", "command"),
          node("b", "command"),
          node("merge", "merge"),
        ],
        [
          ["trigger", "p"],
          ["p", "a"],
          ["p", "b"],
          ["a", "merge"],
          ["b", "merge"],
        ]
      )
    );
    expect(paths.together("a", "b")).toBe(true);
    expect(paths.together("a", "a")).toBe(false);
    expect(paths.together("a", "p")).toBe(false);
    expect(paths.together("a", "trigger")).toBe(false);
    expect(paths.above("a")).toEqual(["p"]);
    expect(paths.above("b")).toEqual(["p"]);
    expect(paths.above("p")).toEqual([]);
  });

  it("orders the parallels of a nested path, the nearest first", () => {
    const paths = pathsOf(
      document(
        [
          node("trigger", "trigger"),
          node("outer", "parallel"),
          node("x", "command"),
          node("inner", "parallel"),
          node("y", "command"),
          node("z", "command"),
          node("mergeOuter", "merge"),
          node("mergeInner", "merge"),
        ],
        [
          ["trigger", "outer"],
          ["outer", "x"],
          ["outer", "inner"],
          ["inner", "y"],
          ["inner", "z"],
          ["x", "mergeOuter"],
          ["y", "mergeInner"],
          ["z", "mergeInner"],
          ["mergeInner", "mergeOuter"],
        ]
      )
    );
    expect(paths.together("y", "z")).toBe(true);
    expect(paths.together("x", "inner")).toBe(true);
    expect(paths.together("x", "y")).toBe(true);
    expect(paths.together("y", "z")).toBe(true);
    expect(paths.above("y")).toEqual(["inner", "outer"]);
    expect(paths.above("x")).toEqual(["outer"]);
  });

  it("puts a block after the merge of every path on its own", () => {
    const paths = pathsOf(
      document(
        [
          node("trigger", "trigger"),
          node("p", "parallel"),
          node("a", "command"),
          node("b", "command"),
          node("merge", "merge"),
          node("after", "command"),
        ],
        [
          ["trigger", "p"],
          ["p", "a"],
          ["p", "b"],
          ["a", "merge"],
          ["b", "merge"],
          ["merge", "after"],
        ]
      )
    );
    expect(paths.together("a", "b")).toBe(true);
    expect(paths.together("a", "after")).toBe(false);
    expect(paths.together("after", "merge")).toBe(false);
    expect(paths.above("after")).toEqual([]);
    expect(paths.above("merge")).toEqual([]);
  });

  it("lets no two blocks of a fan-out without a parallel run together", () => {
    const paths = pathsOf(
      document(
        [
          node("trigger", "trigger"),
          node("a", "command"),
          node("b", "command"),
        ],
        [
          ["trigger", "a"],
          ["trigger", "b"],
        ]
      )
    );
    expect(paths.together("a", "b")).toBe(false);
    expect(paths.above("a")).toEqual([]);
    expect(paths.above("b")).toEqual([]);
  });

  it("keeps two routes of a branch inside one path apart in time", () => {
    const paths = pathsOf(
      document(
        [
          node("trigger", "trigger"),
          node("p", "parallel"),
          node("branch", "branch"),
          node("yes", "command"),
          node("no", "command"),
          node("other", "command"),
          node("merge", "merge"),
        ],
        [
          ["trigger", "p"],
          ["p", "branch"],
          ["p", "other"],
          ["branch", "yes"],
          ["branch", "no"],
          ["yes", "merge"],
          ["no", "merge"],
          ["other", "merge"],
        ]
      )
    );
    expect(paths.together("yes", "no")).toBe(false);
    expect(paths.together("yes", "other")).toBe(true);
    expect(paths.together("no", "other")).toBe(true);
    expect(paths.above("yes")).toEqual(["p"]);
    expect(paths.above("branch")).toEqual(["p"]);
  });
});
