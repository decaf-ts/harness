import { resolve } from "node:path";
import { Service } from "@decaf-ts/core";
import { BaseError } from "@decaf-ts/db-decorators";
import { asFilesError, FilesNotFoundError } from "../shared/errors";

/**
 * @description Resolve a registered workspace id to its canonical root
 * @summary Looks the workspace up through `harness-workspace-registry` and
 * calls `requireRoot`, which re-resolves the stored path with `realpath` and
 * re-applies the allowed and forbidden root checks. An unknown id propagates
 * the registry's `WORKSPACE_NOT_FOUND` (404); an empty id raises
 * {@link FilesNotFoundError} (404); a missing registry service raises a
 * `FilesSearchError`.
 * @param {string} workspaceId - the registered workspace id.
 * @returns {Promise<string>} the canonical absolute workspace root.
 * @throws {WorkspaceError} when the workspace id is unknown or its root is refused.
 * @throws {FilesNotFoundError} when the id is empty.
 * @throws {FilesSearchError} when the workspace registry service is unavailable.
 * @function resolveRegisteredWorkspaceRoot
 * @category Plugins
 * @memberOf module:harness-files
 */
export async function resolveRegisteredWorkspaceRoot(
  workspaceId: string
): Promise<string> {
  let registry: { requireRoot(id: string): Promise<string> };
  try {
    registry = Service.get("harness-workspace-registry") as unknown as {
      requireRoot(id: string): Promise<string>;
    };
  } catch (error: unknown) {
    throw asFilesError(
      error,
      "workspace files requires the workspace registry",
      "FilesSearchError"
    );
  }
  if (typeof workspaceId !== "string" || workspaceId.trim().length === 0) {
    throw new FilesNotFoundError("A workspace id is required");
  }
  try {
    return resolve(await registry.requireRoot(workspaceId.trim()));
  } catch (error: unknown) {
    if (error instanceof BaseError) throw error;
    throw asFilesError(
      error,
      `Cannot resolve workspace "${workspaceId}"`,
      "FilesSearchError"
    );
  }
}

/**
 * @description Resolve the filesystem root for a session-scoped workspace.
 * @summary When the session carries a non-empty `workspaceId`, resolves the
 * registered workspace through `harness-workspace-registry` with `requireRoot`
 * (canonical realpath plus allowed/forbidden-root validation) and returns the
 * resolved absolute path; unknown or invalid workspaces fail closed by
 * propagating the registry error. Falls back to the resolved configured
 * `fallback` root only when the session is unscoped, and returns `undefined`
 * when no fallback is configured.
 * @param {string} [fallback] - configured workspace root to use when unscoped.
 * @param {any} session - durable session record that may carry `workspaceId`.
 * @returns {Promise<string | undefined>} the absolute workspace root, or
 * `undefined` when an unscoped session has no configured fallback.
 * @throws {WorkspaceError} when the session's workspace id is unknown or its
 * path fails registry validation.
 * @function resolveSessionWorkspaceRoot
 * @category Plugins
 * @memberOf module:harness-files
 */
export async function resolveSessionWorkspaceRoot(
  fallback: string | undefined,
  session: any
): Promise<string | undefined> {
  const workspaceId = session?.workspaceId;
  if (typeof workspaceId === "string" && workspaceId.trim().length > 0) {
    const registry = Service.get<any>("harness-workspace-registry");
    return resolve(await registry.requireRoot(workspaceId.trim()));
  }
  return typeof fallback === "string" && fallback.length > 0
    ? resolve(fallback)
    : undefined;
}
