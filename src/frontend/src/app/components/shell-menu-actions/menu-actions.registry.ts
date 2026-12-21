/**
 * @module app/components/shell-menu-actions/menu-actions.registry
 * @description App-side registry of the actions rendered in the Workspace sidebar header.
 * @summary Module-level signal registry in the style of `ui/harness/right-panel/harness-right-panel/right-panel.registry.ts`.
 * Each entry carries a stable id, an i18n label key, a Tabler icon, an order and either a route
 * or a handler; registering returns a disposer. The registry is seeded with ONLY the Home action.
 */
import { InjectionToken, signal } from '@angular/core';

/** One action rendered in the sidebar header actions area. */
export interface IMenuAction {
  /** Stable unique id; also the dedupe key and the button `data-testid` suffix. */
  readonly id: string;
  /** Translation key of the visible and accessible label. */
  readonly labelKey: string;
  /** Tabler icon name. */
  readonly icon: string;
  /** Sort order; lower first. */
  readonly order: number;
  /** Route navigated through the Angular router when the action is chosen. */
  readonly route?: string;
  /** Callback invoked when the action is chosen and no route is set. */
  readonly handler?: () => void;
  /** Optional shortcut command id whose bound keys render in list mode. */
  readonly shortcut?: string;
}

const registered = signal<readonly IMenuAction[]>([]);

/** Registered header actions, sorted by `order`. */
export const menuActions = registered.asReadonly();

/**
 * @description Registers an action in the sidebar header actions area.
 * @summary Registering an id that already exists replaces the previous entry.
 * @param {IMenuAction} entry - Action to register.
 * @returns {() => void} Disposer that removes the entry.
 */
export function registerMenuAction(entry: IMenuAction): () => void {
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

/** Seed action: the Home button navigating to `/home`. */
export const HOME_MENU_ACTION: IMenuAction = {
  id: 'home',
  labelKey: 'menu.home',
  icon: 'ti-home',
  order: 0,
  route: '/home',
};

registerMenuAction(HOME_MENU_ACTION);

/** Lookup returning the bound shortcut keys of a shortcut command id, or an empty list. */
export type ShortcutKeyLookup = (commandId: string) => readonly string[];

/** Optional injection token supplying bound shortcut keys for list-mode rows. */
export const HARNESS_SHORTCUT_KEYS = new InjectionToken<ShortcutKeyLookup>(
  'HARNESS_SHORTCUT_KEYS',
  { providedIn: 'root', factory: () => () => [] },
);
