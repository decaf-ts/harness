import { HarnessError } from "../../../../../core/errors";

export const WORKSPACE_FILE_DRAG_MIME = "application/x-harness-workspace-file";

const WINDOWS_ABSOLUTE = /^[A-Za-z]:[\\/]/;

export class WorkspacePathError extends HarnessError {
  readonly workspaceCode: string;

  constructor(code: string, message: string) {
    super(message, "WorkspacePathError", 400);
    this.workspaceCode = code;
  }
}

export function normalizeWorkspaceRelativePath(input: string): string {
  const raw = typeof input === "string" ? input.trim() : "";
  if (raw.length === 0) return ".";
  if (raw.startsWith("/") || raw.startsWith("\\") || WINDOWS_ABSOLUTE.test(raw)) {
    throw new WorkspacePathError(
      "WORKSPACE_PATH_ABSOLUTE",
      `Workspace paths must be relative, received "${input}"`,
    );
  }
  const segments = raw.replace(/\\/g, "/").split("/");
  const stack: string[] = [];
  for (const segment of segments) {
    if (segment.length === 0 || segment === ".") continue;
    if (segment === "..") {
      if (stack.length === 0) {
        throw new WorkspacePathError(
          "WORKSPACE_PATH_ESCAPE",
          `Workspace path escapes its root: "${input}"`,
        );
      }
      stack.pop();
      continue;
    }
    stack.push(segment);
  }
  return stack.length === 0 ? "." : stack.join("/");
}

export function requireWorkspaceId(workspaceId: string): string {
  if (typeof workspaceId !== "string" || workspaceId.trim().length === 0) {
    throw new WorkspacePathError(
      "WORKSPACE_ID_REQUIRED",
      "A workspace id is required to access workspace files",
    );
  }
  return workspaceId.trim();
}

export function assertWorkspaceFileAccess(
  workspaceId: string,
  activeWorkspaceId: string | null | undefined,
  relativePath: string,
): { workspaceId: string; path: string } {
  const id = requireWorkspaceId(workspaceId);
  if (
    typeof activeWorkspaceId === "string" &&
    activeWorkspaceId.length > 0 &&
    id !== activeWorkspaceId
  ) {
    throw new WorkspacePathError(
      "WORKSPACE_CROSS_ACCESS",
      `Refusing to read workspace "${id}" while "${activeWorkspaceId}" is active`,
    );
  }
  return { workspaceId: id, path: normalizeWorkspaceRelativePath(relativePath) };
}

export function shouldAcceptWorkspaceResponse(
  requestedWorkspaceId: string,
  currentWorkspaceId: string | null | undefined,
): boolean {
  if (!currentWorkspaceId) return false;
  return requestedWorkspaceId === currentWorkspaceId;
}

export function workspaceFilesPath(
  workspaceId: string,
  action: "list" | "read" | "meta",
  relativePath: string,
  query: Record<string, string | number | undefined> = {},
): string {
  const id = encodeURIComponent(requireWorkspaceId(workspaceId));
  const params = new URLSearchParams();
  params.set("path", normalizeWorkspaceRelativePath(relativePath));
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    params.set(key, String(value));
  }
  return `/workspaces/${id}/files/${action}?${params.toString()}`;
}

export function workspaceFileMention(relativePath: string): string {
  return `@${normalizeWorkspaceRelativePath(relativePath)} `;
}

export function fileDragPayload(workspaceId: string, relativePath: string): string {
  return JSON.stringify({
    workspaceId: requireWorkspaceId(workspaceId),
    path: normalizeWorkspaceRelativePath(relativePath),
  });
}

export interface ParsedFileDragPayload {
  workspaceId: string;
  path: string;
}

export function parseFileDragPayload(
  raw: string,
  activeWorkspaceId: string | null | undefined,
): ParsedFileDragPayload | undefined {
  if (typeof raw !== "string" || raw.length === 0) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!parsed || typeof parsed !== "object") return undefined;
  const record = parsed as Record<string, unknown>;
  if (typeof record["workspaceId"] !== "string" || typeof record["path"] !== "string") {
    return undefined;
  }
  try {
    return assertWorkspaceFileAccess(record["workspaceId"], activeWorkspaceId, record["path"]);
  } catch {
    return undefined;
  }
}

export function parentDirectory(absolutePath: string): string {
  const trimmed = typeof absolutePath === "string" ? absolutePath.replace(/\/+$/, "") : "";
  if (trimmed.length === 0) return "/";
  const index = trimmed.lastIndexOf("/");
  if (index <= 0) return "/";
  return trimmed.slice(0, index);
}

export function directoryBaseName(absolutePath: string): string {
  const trimmed = typeof absolutePath === "string" ? absolutePath.replace(/\/+$/, "") : "";
  if (trimmed.length === 0 || trimmed === "/") return "/";
  return trimmed.slice(trimmed.lastIndexOf("/") + 1) || "/";
}

export function reorderIds(
  ids: readonly string[],
  draggedId: string,
  beforeId: string | undefined,
): string[] {
  if (!ids.includes(draggedId)) return [...ids];
  const without = ids.filter((id) => id !== draggedId);
  if (beforeId === undefined || beforeId === draggedId) {
    return [...without, draggedId];
  }
  const index = without.indexOf(beforeId);
  if (index < 0) return [...without, draggedId];
  const next = [...without];
  next.splice(index, 0, draggedId);
  return next;
}
