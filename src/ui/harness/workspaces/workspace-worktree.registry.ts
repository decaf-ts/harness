/**
 * @module ui/harness/workspaces/workspace-worktree.registry
 * @description Workspace chat worktree seat registry.
 * @summary Module-level registry of the one component drawn at the end of the new-conversation
 * row above the composer (`chat-region.composer.worktree`): the git plugin registers its worktree
 * checkbox here, with the id of the plugin that owns it. The row draws the entry while its
 * plugin is active; when the plugin is off the row keeps only the workspace.
 */
import { signal, type EnvironmentInjector, type Type } from '@angular/core';
import type { ComponentLoader } from '../right-panel/harness-right-panel/lazy-component';

/** One component registered for the worktree seat of a new conversation. */
export interface WorkspaceWorktreeEntry {
  /** Stable unique id of the entry; registering the same id replaces it. */
  readonly id: string;
  /** Plugin id that owns the seat; the seat shows nothing while that plugin is off. */
  readonly pluginId?: string;
  /** Standalone component mounted in the seat, when it is part of the first load. */
  readonly component?: Type<unknown>;
  /** Used in place of `component`: loads it when the seat is first drawn. */
  readonly loadComponent?: ComponentLoader;
  /** Injector that creates the component; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
  /** Originating plugin or module name for diagnostics. */
  readonly registrant?: string;
  /** Optional static inputs forwarded to the component when it is mounted. */
  readonly data?: Readonly<Record<string, unknown>>;
  /**
   * Host context input names forwarded to the component. The host supplies `workspaceId`,
   * `workspacePath`, `sessionId`, `apiBaseUrl` and `apiToken`; names not listed here are not passed.
   */
  readonly hostInputs?: readonly string[];
}

const registered = signal<WorkspaceWorktreeEntry | null>(null);

/** Entry registered for the worktree seat, or `null`. */
export const workspaceWorktreeEntry = registered.asReadonly();

/**
 * @description Registers the component drawn in the worktree seat of a new conversation
 * @summary The seat is one: registering replaces the previous entry; the disposer removes the
 * entry only while it is still the registered one.
 * @param {WorkspaceWorktreeEntry} entry - The worktree seat entry to register.
 * @returns {() => void} Disposer that removes the entry.
 * @function registerWorkspaceWorktreeEntry
 */
export function registerWorkspaceWorktreeEntry(
  entry: WorkspaceWorktreeEntry
): () => void {
  registered.set(entry);
  return () => {
    if (registered() === entry) registered.set(null);
  };
}
