/**
 * @module harness-workspaces/ui/components/list/view.registry
 * @description Registry of the component the side menu of the Workspace shows in place of the sessions.
 * @summary One seat: a plugin that declares a panel for the slot `workspace.sidebar.view` fills it.
 */
import { signal, type EnvironmentInjector } from '@angular/core';
import type { ComponentLoader } from '@decaf-ts/harness-core/ui/common';

/** The component registered as the other view of the side menu. */
export interface WorkspaceSidebarViewEntry {
  /** Stable unique id of the entry. */
  readonly id: string;
  /** Translation key of its name. */
  readonly labelKey: string;
  /** Icon of the button that shows it. */
  readonly icon: string;
  /** Plugin that owns it; while that plugin is off there is no button and the sessions show. */
  readonly pluginId?: string;
  /** Loads the component the first time it is shown. */
  readonly loadComponent?: ComponentLoader;
  /** Injector that creates the component; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
  /** Originating plugin or module name for diagnostics. */
  readonly registrant?: string;
  /** Host input names forwarded to the component: `workspaceId`, `workspacePath`, `treeOnly`, `treeTitle` and `focusRequest`. */
  readonly hostInputs?: readonly string[];
}

const registered = signal<WorkspaceSidebarViewEntry | null>(null);

/** Entry registered as the other view of the side menu, or `null`. */
export const workspaceSidebarViewEntry = registered.asReadonly();

/**
 * @description Registers the other view of the side menu of the Workspace
 * @summary Registering replaces the previous entry; the disposer removes the entry only while it is
 * still the registered one.
 * @param {WorkspaceSidebarViewEntry} entry - the entry.
 * @returns {() => void} Disposer that removes the entry.
 * @function registerWorkspaceSidebarViewEntry
 */
export function registerWorkspaceSidebarViewEntry(entry: WorkspaceSidebarViewEntry): () => void {
  registered.set(entry);
  return () => {
    if (registered() === entry) registered.set(null);
  };
}
