/**
 * Verification tests for SAA-2690 Phase 6.5 (UI-05) — pure workspace tree
 * helpers. Scope: directory-first sorting, lazy child-node construction,
 * expand/collapse flattening, recursive lookup, and the immutable node update
 * helpers used by the file tree when a directory expands.
 */
import {
  buildChildNodes,
  findTreeNode,
  flattenVisibleTree,
  rootWorkspaceNode,
  setNodeChildren,
  setNodeError,
  setNodeExpanded,
  setNodeLoading,
  sortDirectoryEntries,
  updateTreeNode,
} from "../../../../src/client/app/pages/chat/sidebar/workspace-tree";
import type {
  WorkspaceDirectoryEntry,
  WorkspaceDirectoryResult,
  WorkspaceTreeNode,
} from "../../../../src/client/app/pages/chat/sidebar/workspace.types";

function node(
  path: string,
  type: WorkspaceTreeNode["type"],
  overrides: Partial<WorkspaceTreeNode> = {},
): WorkspaceTreeNode {
  return {
    name: path.slice(path.lastIndexOf("/") + 1),
    path,
    type,
    depth: 1,
    expanded: false,
    loading: false,
    children: [],
    ...overrides,
  };
}

describe("sortDirectoryEntries", () => {
  it("sorts directories first, then names case-insensitively", () => {
    const entries: WorkspaceDirectoryEntry[] = [
      { name: "charlie.txt", path: "charlie.txt", type: "file" },
      { name: "beta", path: "beta", type: "directory" },
      { name: "Alpha.txt", path: "Alpha.txt", type: "file" },
      { name: "alpha", path: "alpha", type: "directory" },
      { name: "bravo.txt", path: "bravo.txt", type: "file" },
    ];

    expect(sortDirectoryEntries(entries).map((entry) => entry.name)).toEqual([
      "alpha",
      "beta",
      "Alpha.txt",
      "bravo.txt",
      "charlie.txt",
    ]);
  });

  it("does not mutate the input array", () => {
    const entries: WorkspaceDirectoryEntry[] = [
      { name: "b", path: "b", type: "file" },
      { name: "a", path: "a", type: "directory" },
    ];
    const sorted = sortDirectoryEntries(entries);
    expect(sorted).not.toBe(entries);
    expect(entries.map((entry) => entry.name)).toEqual(["b", "a"]);
  });
});

describe("buildChildNodes", () => {
  const result: WorkspaceDirectoryResult = {
    path: "src",
    depth: 1,
    entries: [
      { name: "main.ts", path: "src/main.ts", type: "file" },
      { name: "lib", path: "src/lib", type: "directory" },
      { name: "a.ts", path: "src/a.ts", type: "file" },
    ],
    truncated: false,
  };

  it("maps entries in directory-first order and preserves depth", () => {
    const nodes = buildChildNodes("src", result, 2);
    expect(nodes.map((entry) => entry.name)).toEqual(["lib", "a.ts", "main.ts"]);
    expect(nodes.every((entry) => entry.depth === 2)).toBe(true);
    expect(nodes.every((entry) => entry.expanded === false)).toBe(true);
    expect(nodes.every((entry) => entry.loading === false)).toBe(true);
    expect(nodes.every((entry) => entry.children.length === 0)).toBe(true);
  });

  it("uses the entry path when provided and joins the parent otherwise", () => {
    const withPaths = buildChildNodes("src", result, 1);
    expect(withPaths.find((entry) => entry.name === "main.ts")?.path).toBe(
      "src/main.ts",
    );

    const joined = buildChildNodes("src", {
      path: "src",
      depth: 1,
      entries: [
        { name: "app.ts", path: "", type: "file" },
        { name: "lib", path: "", type: "directory" },
      ],
      truncated: false,
    }, 1);
    expect(joined.map((entry) => entry.path)).toEqual(["src/lib", "src/app.ts"]);

    const atRoot = buildChildNodes(".", {
      path: ".",
      depth: 1,
      entries: [{ name: "README.md", path: "", type: "file" }],
      truncated: false,
    }, 1);
    expect(atRoot[0].path).toBe("README.md");
  });
});

describe("flattenVisibleTree", () => {
  const leaf = node("src/a.ts", "file", { depth: 2 });
  const collapsedDir = node("src/lib", "directory", { depth: 2 });
  const openDir = node("src/ui", "directory", {
    depth: 2,
    expanded: true,
    children: [node("src/ui/button.ts", "file", { depth: 3 })],
  });
  const src = node("src", "directory", {
    depth: 1,
    expanded: true,
    children: [leaf, collapsedDir, openDir],
  });
  const root = node(".", "directory", { depth: 0, expanded: true, children: [src] });

  it("emits only expanded descendants", () => {
    const rows = flattenVisibleTree([root]);
    expect(rows.map((row) => row.node.path)).toEqual([
      ".",
      "src",
      "src/a.ts",
      "src/lib",
      "src/ui",
      "src/ui/button.ts",
    ]);
    expect(rows.map((row) => row.depth)).toEqual([0, 1, 2, 2, 2, 3]);
  });

  it("hides children when a directory is collapsed", () => {
    const collapsed = [{ ...root, children: [{ ...src, expanded: false, children: [] }] }];
    expect(flattenVisibleTree(collapsed).map((row) => row.node.path)).toEqual([
      ".",
      "src",
    ]);
  });

  it("returns an empty list for an empty tree", () => {
    expect(flattenVisibleTree([])).toEqual([]);
  });
});

describe("findTreeNode", () => {
  const tree = [
    node("src", "directory", {
      children: [node("src/a.ts", "file"), node("src/lib", "directory", {
        children: [node("src/lib/b.ts", "file")],
      })],
    }),
  ];

  it("finds a nested node by path", () => {
    expect(findTreeNode(tree, "src/lib/b.ts")?.path).toBe("src/lib/b.ts");
    expect(findTreeNode(tree, "src")?.path).toBe("src");
    expect(findTreeNode(tree, "missing")).toBeUndefined();
  });
});

describe("immutable node updates", () => {
  function tree(): WorkspaceTreeNode[] {
    return [
      node("src", "directory", {
        children: [
          node("src/a.ts", "file"),
          node("src/lib", "directory", {
            children: [node("src/lib/b.ts", "file")],
          }),
        ],
      }),
    ];
  }

  it("setNodeExpanded returns a new tree and leaves the original untouched", () => {
    const before = tree();
    const after = setNodeExpanded(before, "src/lib", true);
    expect(after).not.toBe(before);
    expect(findTreeNode(after, "src/lib")?.expanded).toBe(true);
    expect(findTreeNode(before, "src/lib")?.expanded).toBe(false);
    // A leaf with no children keeps identity when it is not the target.
    expect(findTreeNode(after, "src/a.ts")).toBe(findTreeNode(before, "src/a.ts"));
  });

  it("setNodeChildren marks the directory expanded and clears loading/error", () => {
    const errored = setNodeError(tree(), "src/lib", "boom");
    expect(findTreeNode(errored, "src/lib")).toMatchObject({
      error: "boom",
      loading: false,
      expanded: true,
    });
    // setNodeLoading is a loading transition, so a fresh error is cleared.
    const before = updateTreeNode(errored, "src/lib", (target) => ({
      ...target,
      loading: true,
    }));
    expect(findTreeNode(before, "src/lib")?.loading).toBe(true);

    const after = setNodeChildren(before, "src/lib", [
      node("src/lib/b.ts", "file", { depth: 3 }),
    ]);
    expect(findTreeNode(after, "src/lib")).toMatchObject({
      expanded: true,
      loading: false,
      error: undefined,
    });
    expect(findTreeNode(after, "src/lib")?.children).toHaveLength(1);
    expect(findTreeNode(before, "src/lib")?.children).toHaveLength(1);
  });

  it("setNodeLoading and setNodeError toggle their fields without mutating input", () => {
    const before = tree();
    const loading = setNodeLoading(before, "src", true);
    expect(findTreeNode(loading, "src")?.loading).toBe(true);
    expect(findTreeNode(before, "src")?.loading).toBe(false);

    const errored = setNodeError(before, "src/lib", "cannot read");
    expect(findTreeNode(errored, "src/lib")).toMatchObject({
      loading: false,
      error: "cannot read",
      expanded: true,
    });
    expect(findTreeNode(before, "src/lib")?.error).toBeUndefined();
  });

  it("updateTreeNode applies the updater only to the matching path", () => {
    const before = tree();
    const after = updateTreeNode(before, "src/a.ts", (target) => ({
      ...target,
      name: "renamed.ts",
    }));
    expect(findTreeNode(after, "src/a.ts")?.name).toBe("renamed.ts");
    expect(findTreeNode(before, "src/a.ts")?.name).toBe("a.ts");
    expect(findTreeNode(after, "src/lib/b.ts")?.name).toBe("b.ts");
  });

  it("returns an equivalent tree when the path is absent", () => {
    const before = tree();
    const after = updateTreeNode(before, "nope", (target) => target);
    expect(findTreeNode(after, "src/lib/b.ts")?.path).toBe("src/lib/b.ts");
    expect(findTreeNode(before, "src/lib/b.ts")?.path).toBe("src/lib/b.ts");
  });
});

describe("rootWorkspaceNode", () => {
  it("creates an expanded root node rooted at '.'", () => {
    const root = rootWorkspaceNode("Demo workspace");
    expect(root).toMatchObject({
      name: "Demo workspace",
      path: ".",
      type: "directory",
      depth: 0,
      expanded: true,
      loading: false,
      children: [],
    });
    expect(root.error).toBeUndefined();
  });
});
