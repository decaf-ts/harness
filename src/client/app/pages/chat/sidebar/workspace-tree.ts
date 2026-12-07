import type {
  WorkspaceDirectoryEntry,
  WorkspaceDirectoryResult,
  WorkspaceTreeNode,
  WorkspaceTreeRow,
} from "./workspace.types";

function joinRelative(parentPath: string, name: string): string {
  return parentPath === "." || parentPath.length === 0
    ? name
    : `${parentPath}/${name}`;
}

function compareEntries(left: WorkspaceDirectoryEntry, right: WorkspaceDirectoryEntry): number {
  const leftDir = left.type === "directory";
  const rightDir = right.type === "directory";
  if (leftDir !== rightDir) return leftDir ? -1 : 1;
  return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
}

export function sortDirectoryEntries(
  entries: readonly WorkspaceDirectoryEntry[],
): WorkspaceDirectoryEntry[] {
  return [...entries].sort(compareEntries);
}

export function buildChildNodes(
  parentPath: string,
  result: WorkspaceDirectoryResult,
  depth: number,
): WorkspaceTreeNode[] {
  return sortDirectoryEntries(result.entries).map((entry) => ({
    name: entry.name,
    path: entry.path || joinRelative(parentPath, entry.name),
    type: entry.type,
    depth,
    expanded: false,
    loading: false,
    children: [],
  }));
}

export function flattenVisibleTree(
  nodes: readonly WorkspaceTreeNode[],
  depth = 0,
): WorkspaceTreeRow[] {
  const rows: WorkspaceTreeRow[] = [];
  for (const node of nodes) {
    rows.push({ node, depth });
    if (node.type === "directory" && node.expanded) {
      rows.push(...flattenVisibleTree(node.children, depth + 1));
    }
  }
  return rows;
}

export function findTreeNode(
  nodes: readonly WorkspaceTreeNode[],
  path: string,
): WorkspaceTreeNode | undefined {
  for (const node of nodes) {
    if (node.path === path) return node;
    if (node.children.length > 0) {
      const found = findTreeNode(node.children, path);
      if (found) return found;
    }
  }
  return undefined;
}

export function updateTreeNode(
  nodes: readonly WorkspaceTreeNode[],
  path: string,
  update: (node: WorkspaceTreeNode) => WorkspaceTreeNode,
): WorkspaceTreeNode[] {
  return nodes.map((node) => {
    if (node.path === path) return update(node);
    if (node.children.length === 0) return node;
    return { ...node, children: updateTreeNode(node.children, path, update) };
  });
}

export function setNodeExpanded(
  nodes: readonly WorkspaceTreeNode[],
  path: string,
  expanded: boolean,
): WorkspaceTreeNode[] {
  return updateTreeNode(nodes, path, (node) => ({ ...node, expanded }));
}

export function setNodeChildren(
  nodes: readonly WorkspaceTreeNode[],
  path: string,
  children: WorkspaceTreeNode[],
): WorkspaceTreeNode[] {
  return updateTreeNode(nodes, path, (node) => ({
    ...node,
    children,
    expanded: true,
    loading: false,
    error: undefined,
  }));
}

export function setNodeLoading(
  nodes: readonly WorkspaceTreeNode[],
  path: string,
  loading: boolean,
): WorkspaceTreeNode[] {
  return updateTreeNode(nodes, path, (node) => ({ ...node, loading, error: undefined }));
}

export function setNodeError(
  nodes: readonly WorkspaceTreeNode[],
  path: string,
  error: string,
): WorkspaceTreeNode[] {
  return updateTreeNode(nodes, path, (node) => ({
    ...node,
    loading: false,
    error,
    expanded: true,
  }));
}

export function rootWorkspaceNode(title: string): WorkspaceTreeNode {
  return {
    name: title,
    path: ".",
    type: "directory",
    depth: 0,
    expanded: true,
    loading: false,
    children: [],
    error: undefined,
  };
}
