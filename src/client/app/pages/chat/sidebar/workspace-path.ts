import { HarnessError } from "../../../../../core/errors";

/**
 * @description MIME type carried by dragged workspace file payloads.
 * @summary Identifies drag-and-drop payloads containing a workspace id and a
 * normalized workspace-relative file path.
 * @const {string} WORKSPACE_FILE_DRAG_MIME
 * @category Client
 */
export const WORKSPACE_FILE_DRAG_MIME = "application/x-harness-workspace-file";

const WINDOWS_ABSOLUTE = /^[A-Za-z]:[\\/]/;

/**
 * @description Error raised when a workspace path or id fails client-side
 * validation.
 * @summary Extends {@link HarnessError} with a stable workspace error code
 * exposed through `workspaceCode`.
 * @class WorkspacePathError
 * @extends HarnessError
 * @category Client
 */
export class WorkspacePathError extends HarnessError {
  readonly workspaceCode: string;

  constructor(code: string, message: string) {
    super(message, "WorkspacePathError", 400);
    this.workspaceCode = code;
  }
}

/**
 * @description Normalize a workspace-relative path into a safe POSIX-style form.
 * @summary Trims the input, rejects absolute POSIX, Windows, and backslash
 * paths, resolves `.` and `..` segments while rejecting escapes above the
 * workspace root, and returns `"."` for an empty result.
 * @param {string} input - raw workspace-relative path.
 * @returns {string} the normalized relative path, or `"."` for the root.
 * @throws {WorkspacePathError} with `WORKSPACE_PATH_ABSOLUTE` or
 * `WORKSPACE_PATH_ESCAPE` when the path is absolute or escapes its root.
 * @function normalizeWorkspaceRelativePath
 * @category Client
 */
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

/**
 * @description Validate and trim a workspace id.
 * @param {string} workspaceId - candidate workspace id.
 * @returns {string} the trimmed non-empty workspace id.
 * @throws {WorkspacePathError} with `WORKSPACE_ID_REQUIRED` when the id is
 * missing or blank.
 * @function requireWorkspaceId
 * @category Client
 */
export function requireWorkspaceId(workspaceId: string): string {
  if (typeof workspaceId !== "string" || workspaceId.trim().length === 0) {
    throw new WorkspacePathError(
      "WORKSPACE_ID_REQUIRED",
      "A workspace id is required to access workspace files",
    );
  }
  return workspaceId.trim();
}

/**
 * @description Validate that a workspace file request matches the active
 * workspace.
 * @summary Requires a non-empty workspace id, rejects requests targeting a
 * different workspace while another workspace is active, and normalizes the
 * requested relative path.
 * @param {string} workspaceId - workspace id being requested.
 * @param {(string|null)} [activeWorkspaceId] - currently active workspace id.
 * @param {string} relativePath - requested workspace-relative path.
 * @returns {Object} the validated `{ workspaceId, path }` pair.
 * @throws {WorkspacePathError} when the id is missing, the workspace differs
 * from the active workspace, or the path is invalid.
 * @function assertWorkspaceFileAccess
 * @category Client
 */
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

/**
 * @description Decide whether a workspace file response still belongs to the
 * active workspace.
 * @param {string} requestedWorkspaceId - workspace id the request was issued for.
 * @param {(string|null)} [currentWorkspaceId] - currently active workspace id.
 * @returns {boolean} `true` only when a current workspace is set and matches
 * the requested workspace.
 * @function shouldAcceptWorkspaceResponse
 * @category Client
 */
export function shouldAcceptWorkspaceResponse(
  requestedWorkspaceId: string,
  currentWorkspaceId: string | null | undefined,
): boolean {
  if (!currentWorkspaceId) return false;
  return requestedWorkspaceId === currentWorkspaceId;
}

/**
 * @description Build a workspace files API path with a normalized query.
 * @summary Validates the workspace id and relative path, selects the `list`,
 * `read`, `meta`, or `raw` endpoint, and appends the supplied query params.
 * @param {string} workspaceId - the workspace id.
 * @param {"list"|"read"|"meta"|"raw"} action - the file endpoint action.
 * @param {string} relativePath - workspace-relative path to normalize.
 * @param {Object} [query={}] - optional extra query values (skipped when undefined).
 * @returns {string} the encoded `/workspaces/:id/files/:action?...` path.
 * @function workspaceFilesPath
 * @category Client
 */
export function workspaceFilesPath(
  workspaceId: string,
  action: "list" | "read" | "meta" | "raw",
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

/**
 * @description Build the `@path` mention token for a workspace file.
 * @summary Normalizes the path and appends a trailing space so the token
 * separates cleanly in the composer.
 * @param {string} relativePath - workspace-relative file path.
 * @returns {string} the `@path ` mention text.
 * @function workspaceFileMention
 * @category Client
 */
export function workspaceFileMention(relativePath: string): string {
  return `@${normalizeWorkspaceRelativePath(relativePath)} `;
}

/**
 * @description Serialize a workspace file drag payload.
 * @param {string} workspaceId - workspace id that owns the file.
 * @param {string} relativePath - workspace-relative file path.
 * @returns {string} JSON payload with `workspaceId` and normalized `path`.
 * @throws {WorkspacePathError} when the workspace id or path is invalid.
 * @function fileDragPayload
 * @category Client
 */
export function fileDragPayload(workspaceId: string, relativePath: string): string {
  return JSON.stringify({
    workspaceId: requireWorkspaceId(workspaceId),
    path: normalizeWorkspaceRelativePath(relativePath),
  });
}

/**
 * @description Validated workspace file drag payload.
 * @interface ParsedFileDragPayload
 * @category Client
 */
export interface ParsedFileDragPayload {
  workspaceId: string;
  path: string;
}

/**
 * @description Parse and validate a workspace file drag payload.
 * @summary Parses the JSON payload and runs it through
 * {@link assertWorkspaceFileAccess}; malformed payloads and cross-workspace
 * requests return `undefined`.
 * @param {string} raw - serialized drag payload.
 * @param {(string|null)} [activeWorkspaceId] - currently active workspace id.
 * @returns {ParsedFileDragPayload | undefined} the validated payload, or
 * `undefined` when invalid or blocked.
 * @function parseFileDragPayload
 * @category Client
 */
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

/**
 * @description Resolve the parent directory of an absolute POSIX path.
 * @param {string} absolutePath - absolute directory or file path.
 * @returns {string} the parent path, or `"/"` for root-level input.
 * @function parentDirectory
 * @category Client
 */
export function parentDirectory(absolutePath: string): string {
  const trimmed = typeof absolutePath === "string" ? absolutePath.replace(/\/+$/, "") : "";
  if (trimmed.length === 0) return "/";
  const index = trimmed.lastIndexOf("/");
  if (index <= 0) return "/";
  return trimmed.slice(0, index);
}

/**
 * @description Resolve the display basename of an absolute directory path.
 * @param {string} absolutePath - absolute directory path.
 * @returns {string} the trailing path segment, or `"/"` for the root.
 * @function directoryBaseName
 * @category Client
 */
export function directoryBaseName(absolutePath: string): string {
  const trimmed = typeof absolutePath === "string" ? absolutePath.replace(/\/+$/, "") : "";
  if (trimmed.length === 0 || trimmed === "/") return "/";
  return trimmed.slice(trimmed.lastIndexOf("/") + 1) || "/";
}

/**
 * @description Reorder ids by dragging one id before another.
 * @summary Unknown dragged ids leave the order unchanged; a missing or
 * self-referential target moves the dragged id to the end.
 * @param {string[]} ids - current ordered ids.
 * @param {string} draggedId - id being moved.
 * @param {string} [beforeId] - id before which to insert the dragged id.
 * @returns {string[]} a new array with the updated order.
 * @function reorderIds
 * @category Client
 */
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
