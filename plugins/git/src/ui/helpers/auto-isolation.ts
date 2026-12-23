/**
 * @module harness-git/ui/helpers/auto-isolation
 * @description Isolation of a new session into a fresh managed worktree.
 * @summary Builds the new-session target of the git plugin: while `autoIsolate` is on and the
 * workspace is a repository outside the managed worktree folder, the target creates a managed
 * `wt/<name>` worktree (from the current commit or the remote default branch, per
 * `autoBaseline`), registers it as a workspace and answers the new workspace id. Any failure,
 * and a workspace that already lives inside the managed folder, answers `null` so the session
 * starts as today; a half-created worktree is removed again.
 */
import { GIT_WORKTREE_BRANCH_PREFIX } from "../../shared/index";
import type { IGitTransport } from "../transport/git.transport";

/** Resolves the workspace a new session starts in, or nothing to keep the present one. */
export type NewSessionTarget = (workspaceId: string) => Promise<string | null | undefined>;

/** What the auto-isolation target needs from the application that mounts it. */
export interface AutoIsolationContext {
  /** Git transport used for the config, status and worktree calls. */
  readonly transport: IGitTransport;
  /** Folder of a registered workspace, or `undefined` when it is unknown. */
  readonly workspacePath: (workspaceId: string) => string | undefined;
  /** Registers a folder as a workspace and answers its workspace id. */
  readonly createWorkspace: (path: string) => Promise<string | null | undefined>;
}

/** Whether a folder is inside the configured managed worktree folder. */
export function insideWorktreeHome(path: string, home: string): boolean {
  if (!home) return false;
  const normalized = home.replace(/[\\/]+$/, "");
  return (
    path === normalized ||
    path.startsWith(`${normalized}/`) ||
    path.startsWith(`${normalized}\\`)
  );
}

/**
 * @description New-session target that isolates a session in a fresh managed worktree
 * @param {AutoIsolationContext} context - transport and workspace callbacks of the host.
 * @returns {NewSessionTarget} resolver answering the new workspace id, or `null` to keep the
 * present workspace.
 * @function autoIsolationTarget
 */
export function autoIsolationTarget(
  context: AutoIsolationContext
): NewSessionTarget {
  return async (workspaceId: string) => {
    const path = context.workspacePath(workspaceId);
    if (!path) return null;
    const config = await context.transport
      .config(workspaceId)
      .catch(() => null);
    if (!config?.autoIsolate) return null;
    if (insideWorktreeHome(path, config.worktreesHome)) return null;
    const status = await context.transport
      .status(workspaceId)
      .catch(() => null);
    if (!status?.isRepo) return null;
    // The server answers the folder of this checkout, so a linked one is recognised by its branch.
    const list = await context.transport.worktrees(workspaceId).catch(() => null);
    const checkout = list?.worktrees.find((worktree) => worktree.current);
    if (!checkout || (!checkout.main && checkout.branch.startsWith(GIT_WORKTREE_BRANCH_PREFIX))) return null;
    const name = `s-${Date.now().toString(36)}`;
    const baseRef =
      config.autoBaseline === "default" ? "origin/HEAD" : undefined;
    const created = await context.transport
      .addWorktree(workspaceId, name, baseRef)
      .catch(() => null);
    if (!created?.ok) return null;
    let registered: string | null | undefined;
    try {
      registered = await context.createWorkspace(created.path);
    } catch {
      registered = null;
    }
    if (!registered) {
      await context.transport
        .removeWorktree(workspaceId, created.path, { acceptLosses: ["uncommitted-files"] })
        .catch(() => undefined);
      return null;
    }
    return registered;
  };
}
