/**
 * @module harness-workspaces/ui/components/chat/conversation.registry
 * @description Workspace chat conversation window registry.
 * @summary Module-level registry of the one component the read-only conversation window draws
 * (`workspace.conversation`): the agents plugin registers its conversation screen here with the
 * id of the plugin that owns it. Registering replaces the previous entry; the disposer removes
 * the entry only while it is still the registered one.
 */
import { signal, type EnvironmentInjector } from "@angular/core";
import type { ComponentLoader } from "@decaf-ts/harness-core/ui/common";

/** One component registered for the read-only conversation window of the Workspace. */
export interface WorkspaceConversationEntry {
  /** Stable unique id of the entry; registering replaces it. */
  readonly id: string;
  /** Plugin id that owns the screen; the window shows it while that plugin is on. */
  readonly pluginId?: string;
  /** Loads its screen, the first time the window opens. */
  readonly loadComponent?: ComponentLoader;
  /** Injector that creates the component; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
  /** Originating plugin or module name for diagnostics. */
  readonly registrant?: string;
  /**
   * Host context input names forwarded to the component when it is mounted. The host supplies
   * `sessionId`; names not listed here are not passed.
   */
  readonly hostInputs?: readonly string[];
}

const registered = signal<WorkspaceConversationEntry | null>(null);

/** Entry registered for the read-only conversation window, or `null`. */
export const workspaceConversationEntry = registered.asReadonly();

/**
 * @description Registers the screen drawn in the read-only conversation window
 * @summary The window is one: registering replaces the previous entry; the disposer removes the
 * entry only while it is still the registered one.
 * @param {WorkspaceConversationEntry} entry - The conversation window entry to register.
 * @returns {() => void} Disposer that removes the entry.
 * @function registerWorkspaceConversationEntry
 */
export function registerWorkspaceConversationEntry(
  entry: WorkspaceConversationEntry
): () => void {
  registered.set(entry);
  return () => {
    if (registered() === entry) registered.set(null);
  };
}
