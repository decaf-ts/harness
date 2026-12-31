/**
 * @module harness-board/ui/components/harness-board-page/toolbar.registry
 * @description The buttons the other plugins add to the bar of the board.
 * @summary Built as the views of the orchestration page: the slot `board.toolbar`
 * hands each panel here, by its `order`; a plugin that is off gives no injector
 * and its button is left out.
 */
import { signal, type EnvironmentInjector } from "@angular/core";
import type { ComponentLoader } from "@decaf-ts/harness-core/ui/common";

/** One button of another plugin in the bar of the board. */
export interface BoardToolbarEntry {
  /** Id of the panel; unique in the slot. */
  readonly id: string;
  /** Translation key of its text, when it has no `menu.title`. */
  readonly title?: string;
  /** Text of the row in the menu of the extra buttons. */
  readonly menu?: { readonly title: string };
  readonly order: number;
  /** Host inputs the panel declares; the bar gives `projectId`, `workspaceId` and `sessionId`. */
  readonly hostInputs?: readonly string[];
  /** Loads its screen, the first time it is drawn. */
  readonly loadComponent?: ComponentLoader;
  /** Creates the screen; absent while the plugin of the panel is off. */
  readonly injector?: EnvironmentInjector;
}

const registered = signal<readonly BoardToolbarEntry[]>([]);

/** The registered buttons, by their order. */
export const boardToolbarEntries = registered.asReadonly();

/**
 * @description Puts a button in the bar of the board
 * @summary Registering an id that already exists replaces the row before.
 * @param {BoardToolbarEntry} entry - the button.
 * @returns {() => void} disposer that takes it back.
 * @function registerBoardToolbarEntry
 */
export function registerBoardToolbarEntry(entry: BoardToolbarEntry): () => void {
  registered.update((all) =>
    [...all.filter((other) => other.id !== entry.id), entry].sort(
      (left, right) => left.order - right.order || left.id.localeCompare(right.id)
    )
  );
  return () => registered.update((all) => all.filter((other) => other !== entry));
}
