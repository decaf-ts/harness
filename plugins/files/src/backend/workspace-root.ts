import { resolve } from "node:path";
import { Service } from "@decaf-ts/core";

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
