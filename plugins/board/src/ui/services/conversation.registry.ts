/**
 * @module harness-board/ui/services/conversation.registry
 * @description The read-only conversation another plugin gives to the drawer window.
 */
import { signal, type EnvironmentInjector } from "@angular/core";
import type { ComponentLoader } from "@decaf-ts/harness-core/ui/common";

/** One conversation screen of another plugin. */
export interface ConversationEntry {
  readonly id: string;
  readonly order: number;
  /** Loads its screen, the first time the window opens. */
  readonly loadComponent?: ComponentLoader;
  /** Creates the screen; the one of the application when absent. */
  readonly injector?: EnvironmentInjector;
}

const registered = signal<readonly ConversationEntry[]>([]);

/** The registered conversation screens, by their order. */
export const conversationEntries = registered.asReadonly();

/**
 * @description Registers the conversation screen of a plugin
 * @param {ConversationEntry} entry - the screen.
 * @returns {() => void} disposer that takes it back.
 * @function registerConversationEntry
 */
export function registerConversationEntry(entry: ConversationEntry): () => void {
  registered.update((all) => [...all, entry].sort((left, right) => left.order - right.order));
  return () => registered.update((all) => all.filter((other) => other !== entry));
}
