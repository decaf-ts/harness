/**
 * @module ui/harness/workspaces/harness-workspace-topbar-host/workspace-topbar.registry
 * @description Workspace topbar plugin action registry.
 * @summary Module-level registry of the plugin actions available in the Workspace topbar
 * (`ngx-decaf-harness-workspace-topbar-host`). Each plugin registers one {@link WorkspaceTopbarEntry} — a
 * stable id, an order, the loader of the standalone component rendered after the new-session button and
 * optional host input names — and receives a disposer. The registry is reactive (signals), so
 * the host picks up entries registered after it mounted.
 */
import { signal, type EnvironmentInjector } from '@angular/core';
import type { ComponentLoader } from '../../right-panel/harness-right-panel/lazy-component';

/** One plugin action registered for the Workspace topbar. */
export interface WorkspaceTopbarEntry {
  /** Stable unique id of the entry; also the dedupe key. */
  readonly id: string;
  /** Sort order of the rendered actions; lower first. */
  readonly order: number;
  /** Loads the standalone component mounted after the new-session button; it is drawn once loaded. */
  readonly loadComponent?: ComponentLoader;
  /** Injector that creates the component; absent while the plugin of the panel is off. */
  readonly injector?: EnvironmentInjector;
  /** Originating plugin or module name for diagnostics. */
  readonly registrant?: string;
  /**
   * Host context input names forwarded to the component when it is mounted. The host supplies
   * `workspaceId`, `workspacePath`, `defaultEditor`, `apiBaseUrl` and `apiToken`; names not listed
   * here are not passed.
   */
  readonly hostInputs?: readonly string[];
}

const registered = signal<readonly WorkspaceTopbarEntry[]>([]);

/** Registered topbar action entries, sorted by `order`. */
export const workspaceTopbarEntries = registered.asReadonly();

/**
 * @description Registers a plugin action for the Workspace topbar.
 * @summary Registering an id that already exists replaces the previous entry.
 * @param {WorkspaceTopbarEntry} entry - The topbar action entry to register.
 * @returns {() => void} Disposer that removes the entry.
 */
export function registerWorkspaceTopbarEntry(entry: WorkspaceTopbarEntry): () => void {
  const add = (): void => {
    registered.update((entries) => {
      const next = [...entries.filter((candidate) => candidate.id !== entry.id), entry];
      return next.sort((left, right) => left.order - right.order);
    });
  };
  add();
  return () => {
    registered.update((entries) => entries.filter((candidate) => candidate !== entry));
  };
}
