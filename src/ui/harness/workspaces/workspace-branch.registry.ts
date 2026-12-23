/**
 * @module ui/harness/workspaces/workspace-branch.registry
 * @description Workspace chat footer branch seat registry.
 * @summary Module-level registry of the one component drawn in place of the footer branch label
 * (`workspace-footer-branch`): the git plugin registers its branch selector here, with the id of
 * the plugin that owns it. The chat footer draws the entry while its plugin is active; otherwise
 * (and while no entry is registered) it keeps the plain label of today.
 */
import { signal, type EnvironmentInjector, type Type } from '@angular/core';
import type { ComponentLoader } from '../right-panel/harness-right-panel/lazy-component';

/** One component registered for the chat footer branch seat. */
export interface WorkspaceBranchEntry {
  /** Stable unique id of the entry; registering the same id replaces it. */
  readonly id: string;
  /** Plugin id that owns the seat; the seat shows nothing while that plugin is off. */
  readonly pluginId?: string;
  /** Standalone component mounted in the seat, when it is part of the first load. */
  readonly component?: Type<unknown>;
  /**
   * Used in place of `component`: loads it when the seat is first drawn. The plain branch label
   * stays in the seat until then, and when the load fails.
   */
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

const registered = signal<WorkspaceBranchEntry | null>(null);

/** Entry registered for the chat footer branch seat, or `null`. */
export const workspaceBranchEntry = registered.asReadonly();

/**
 * @description Registers the component drawn in the chat footer branch seat
 * @summary The seat is one: registering replaces the previous entry; the disposer removes the entry
 * only while it is still the registered one.
 * @param {WorkspaceBranchEntry} entry - The branch seat entry to register.
 * @returns {() => void} Disposer that removes the entry.
 * @function registerWorkspaceBranchEntry
 */
export function registerWorkspaceBranchEntry(
  entry: WorkspaceBranchEntry
): () => void {
  registered.set(entry);
  return () => {
    if (registered() === entry) registered.set(null);
  };
}
