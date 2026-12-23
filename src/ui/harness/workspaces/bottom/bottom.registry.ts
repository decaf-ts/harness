/**
 * @module ui/harness/workspaces/bottom/bottom.registry
 * @description Registry of the component drawn in the bottom part of the Workspace page.
 * @summary The bottom part is one seat: a plugin that declares a panel for the slot `workspace.dock.bottom` fills it.
 */
import { signal, type EnvironmentInjector } from '@angular/core';
import type { ComponentLoader } from '../../right-panel/harness-right-panel/lazy-component';

/** Start of the `instanceKey` given to the component; the id of the workspace follows it. */
export const WORKSPACE_BOTTOM_KEY = 'bottom.';

/** The component registered for the bottom part of the Workspace page. */
export interface WorkspaceBottomEntry {
  /** Stable unique id of the entry. */
  readonly id: string;
  /** Translation key of its name. */
  readonly labelKey: string;
  /** Plugin that owns it; while that plugin is off the seat offers its settings instead. */
  readonly pluginId?: string;
  /** Settings section that turns the plugin on; {@link pluginId} when absent. */
  readonly settingsKey?: string;
  /** Loads the component the first time the bottom part is shown; absent while the plugin is off. */
  readonly loadComponent?: ComponentLoader;
  /** Injector that creates the component; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
  /** Originating plugin or module name for diagnostics. */
  readonly registrant?: string;
  /**
   * Host input names forwarded to the component: `workspaceId`, `sessionId`, `apiBaseUrl`, `apiToken`,
   * `instanceKey` and `takeFocus` (whether the person has just asked for it). Names not listed are not passed.
   */
  readonly hostInputs?: readonly string[];
}

const registered = signal<WorkspaceBottomEntry | null>(null);

/** Entry registered for the bottom part, or `null`. */
export const workspaceBottomEntry = registered.asReadonly();

/**
 * @description Registers the component of the bottom part of the Workspace page
 * @summary Registering replaces the previous entry; the disposer removes the entry only while it is
 * still the registered one.
 * @param {WorkspaceBottomEntry} entry - the entry.
 * @returns {() => void} Disposer that removes the entry.
 * @function registerWorkspaceBottomEntry
 */
export function registerWorkspaceBottomEntry(entry: WorkspaceBottomEntry): () => void {
  registered.set(entry);
  return () => {
    if (registered() === entry) registered.set(null);
  };
}
