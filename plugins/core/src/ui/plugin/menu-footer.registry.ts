/**
 * @module harness-core/ui/plugin/menu-footer.registry
 * @description Registry of the icon buttons a plugin puts in the footer of the side menu, on the line of Log out.
 */
import { signal } from "@angular/core";

/** One icon button of the menu footer. */
export interface IMenuFooterAction {
  /** Stable unique id; also the dedupe key and the button `data-testid` suffix. */
  readonly id: string;
  /** Translation key of the accessible label and tooltip. */
  readonly labelKey: string;
  /** Icon name. */
  readonly icon: string;
  /** Sort order; lower first. */
  readonly order: number;
  /** Route opened when the button is chosen. */
  readonly route: string;
  /** Whether the button looks active; read in the template, so it may read signals. */
  readonly active?: () => boolean;
}

const registered = signal<readonly IMenuFooterAction[]>([]);

/** Registered footer actions, sorted by `order`. */
export const menuFooterActions = registered.asReadonly();

/**
 * @description Registers an action in the menu footer
 * @summary Registering an id that already exists replaces the previous entry.
 * @param {IMenuFooterAction} entry - action to register.
 * @return {function(): void} disposer that removes the entry.
 * @function registerMenuFooterAction
 */
export function registerMenuFooterAction(entry: IMenuFooterAction): () => void {
  registered.update((entries) =>
    [...entries.filter((candidate) => candidate.id !== entry.id), entry].sort((a, b) => a.order - b.order)
  );
  return () => registered.update((entries) => entries.filter((candidate) => candidate !== entry));
}
