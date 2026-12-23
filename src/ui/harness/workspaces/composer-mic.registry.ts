/**
 * @module ui/harness/workspaces/composer-mic.registry
 * @description Workspace chat composer microphone seat registry.
 * @summary Module-level registry of the one component drawn in place of the disabled
 * microphone button of the composer (`chat-region.composer.microphone`): the voice plugin
 * registers its mic button here, with the id of the plugin that owns it. The chat draws the
 * entry while its plugin is active; otherwise (and while no entry is registered) it keeps the
 * always-disabled plain button of today. While the seat asks for the row
 * ({@link workspaceComposerMicExpanded}) the chat hides its other controls.
 */
import { signal, type EnvironmentInjector, type Type } from '@angular/core';
import type { ComponentLoader } from '../right-panel/harness-right-panel/lazy-component';

/** One component registered for the chat composer microphone seat. */
export interface WorkspaceComposerMicEntry {
  /** Stable unique id of the entry; registering the same id replaces it. */
  readonly id: string;
  /** Plugin id that owns the seat; the seat shows nothing while that plugin is off. */
  readonly pluginId?: string;
  /** Standalone component mounted in the seat, when it is part of the first load. */
  readonly component?: Type<unknown>;
  /**
   * Used in place of `component`: loads it when the seat is first drawn. The plain disabled
   * button stays in the seat until then, and when the load fails.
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

const registered = signal<WorkspaceComposerMicEntry | null>(null);

/**
 * Set by the component in the seat while it needs the whole row of the composer (recording): the
 * chat hides the other controls of the row without destroying them, except the button that stops a
 * running agent. The component sets it back to `false`, also when it is destroyed.
 */
export const workspaceComposerMicExpanded = signal(false);

/** Entry registered for the chat composer microphone seat, or `null`. */
export const workspaceComposerMicEntry = registered.asReadonly();

/**
 * @description Registers the component drawn in the chat composer microphone seat
 * @summary The seat is one: registering replaces the previous entry; the disposer removes the
 * entry only while it is still the registered one.
 * @param {WorkspaceComposerMicEntry} entry - The composer microphone seat entry to register.
 * @returns {() => void} Disposer that removes the entry.
 * @function registerWorkspaceComposerMicEntry
 */
export function registerWorkspaceComposerMicEntry(
  entry: WorkspaceComposerMicEntry
): () => void {
  registered.set(entry);
  return () => {
    if (registered() === entry) registered.set(null);
  };
}
