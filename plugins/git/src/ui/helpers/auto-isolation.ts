/**
 * @module harness-git/ui/helpers/auto-isolation
 * @description Isolation of a new session into a fresh managed worktree.
 * @summary Builds the isolation provider of the git plugin: it inspects whether the worktree
 * choice applies to a workspace (a repository outside the managed worktree folder, whose
 * starting value comes from `autoIsolate`) and creates a managed `wt/<name>` worktree on request
 * (from the current commit or the remote default branch, per `autoBaseline`), registers it as a
 * workspace and answers the new workspace id. Failures reject with the reason so the composer can
 * show it; a half-created worktree is removed again.
 */
import type { NewSessionIsolationInfo, NewSessionIsolationProvider } from "@decaf-ts/harness-core/ui/common";
import { GIT_WORKTREE_BRANCH_PREFIX, type GitOperationError } from "../../shared/index";
import type { IGitTransport } from "../transport/git.transport";

/** What the isolation provider needs from the application that mounts it. */
export interface AutoIsolationContext {
  /** Git transport used for the config, status and worktree calls. */
  readonly transport: IGitTransport;
  /** Folder of a registered workspace, or `undefined` when it is unknown. */
  readonly workspacePath: (workspaceId: string) => string | undefined;
  /** Registers a folder as a workspace and answers its workspace id. */
  readonly createWorkspace: (path: string) => Promise<string | null | undefined>;
  /** Removes the registration of a workspace that was just created, when there is one. */
  readonly removeWorkspace?: (workspaceId: string) => Promise<void> | void;
  /** Translates a copy key and fills its parameters; missing keys stay as they are. */
  readonly text?: (key: string, params?: Record<string, unknown>) => string;
  /** Reads a refused git operation as user-facing text; defaults to its message. */
  readonly errorText?: (error: GitOperationError) => string;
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

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @description New-session isolation provider of the git plugin
 * @param {AutoIsolationContext} context - transport, workspace callbacks and error copy of the host.
 * @returns {NewSessionIsolationProvider} provider that inspects the workspace and creates its
 * worktree, rejecting with the reason when it cannot.
 * @function autoIsolationProvider
 */
export function autoIsolationProvider(
  context: AutoIsolationContext
): Required<NewSessionIsolationProvider> {
  const text = context.text ?? ((key: string, params?: Record<string, unknown>) => {
    const values = params ? Object.entries(params).map(([name, value]) => `${name}=${String(value)}`).join(", ") : "";
    return values ? `${key} (${values})` : key;
  });
  const refused = (error: GitOperationError): string =>
    context.errorText?.(error) ?? error.message;
  /** Worktrees this provider created and registered, by their new workspace id. */
  const justCreated = new Map<string, { readonly sourceWorkspaceId: string; readonly path: string }>();

  /** Whether the workspace can still be isolated into a fresh managed worktree. */
  const applies = async (
    workspaceId: string
  ): Promise<{ path: string; config: NonNullable<Awaited<ReturnType<IGitTransport["config"]>>> } | null> => {
    const path = context.workspacePath(workspaceId);
    if (!path) return null;
    const config = await context.transport.config(workspaceId).catch(() => null);
    if (!config) return null;
    if (insideWorktreeHome(path, config.worktreesHome)) return null;
    const status = await context.transport.status(workspaceId).catch(() => null);
    if (!status?.isRepo) return null;
    // The server answers the folder of this checkout, so a linked one is recognised by its branch.
    const list = await context.transport.worktrees(workspaceId).catch(() => null);
    const checkout = list?.worktrees.find((worktree) => worktree.current);
    if (!checkout || (!checkout.main && checkout.branch.startsWith(GIT_WORKTREE_BRANCH_PREFIX))) return null;
    return { path, config };
  };

  return {
    async inspect(workspaceId: string): Promise<NewSessionIsolationInfo> {
      const found = await applies(workspaceId);
      if (!found) return { available: false, defaultEnabled: false };
      return {
        available: true,
        defaultEnabled: found.config.autoIsolate,
      };
    },

    async isolate(workspaceId: string): Promise<string> {
      const found = await applies(workspaceId);
      if (!found) {
        throw new Error(text("harness.git.selector.error.worktreeUnavailable"));
      }
      const name = `s-${Date.now().toString(36)}`;
      const baseRef = found.config.autoBaseline === "default" ? "origin/HEAD" : undefined;
      let created: Awaited<ReturnType<IGitTransport["addWorktree"]>>;
      try {
        created = await context.transport.addWorktree(workspaceId, name, baseRef);
      } catch (error) {
        throw new Error(
          text("harness.git.selector.error.worktreeCreateFailed", { error: messageOf(error) }),
          { cause: error }
        );
      }
      if (!created.ok) throw new Error(refused(created.error));
      let registered: string | null | undefined;
      try {
        registered = await context.createWorkspace(created.path);
      } catch (error) {
        await context.transport
          .removeWorktree(workspaceId, created.path, { acceptLosses: ["uncommitted-files"] })
          .catch(() => undefined);
        throw new Error(
          text("harness.git.selector.error.worktreeRegisterFailed", { error: messageOf(error) }),
          { cause: error }
        );
      }
      if (!registered) {
        await context.transport
          .removeWorktree(workspaceId, created.path, { acceptLosses: ["uncommitted-files"] })
          .catch(() => undefined);
        throw new Error(text("harness.git.selector.error.worktreeRegisterFailed"));
      }
      justCreated.set(registered, { sourceWorkspaceId: workspaceId, path: created.path });
      return registered;
    },

    async discard(workspaceId: string): Promise<void> {
      const worktree = justCreated.get(workspaceId);
      if (!worktree) return;
      // No accepted losses: git refuses a worktree with changes of its own, kept for the user.
      const removed = await context.transport
        .removeWorktree(worktree.sourceWorkspaceId, worktree.path, { deleteBranch: true })
        .catch(() => null);
      if (!removed?.ok) return;
      justCreated.delete(workspaceId);
      try {
        await context.removeWorkspace?.(workspaceId);
      } catch {
        // The worktree is gone; a registration that could not be removed is not removed here.
      }
    },
  };
}
