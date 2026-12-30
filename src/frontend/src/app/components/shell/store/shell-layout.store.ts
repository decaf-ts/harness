/**
 * @module components/root-shell/store/shell-layout.store
 * @description Persisted layout state of the root shell.
 * @summary Defined with the frontend runtime `defineStore` and `persist`, so the snapshot is
 * rehydrated when an instance is created and written back on every action. The shell commits a
 * whole snapshot through `replace` after a debounce, never on every pointer move.
 */
import { defineStore } from '../../../runtime/store';
import type { ShellDockPosition, ShellPoint, ShellRegionPosition } from '../types';
import { SHELL_FOOTER_MIN_HEIGHT } from '../types';

/**
 * @description Persisted layout of the root shell, one entry per region.
 * @interface ShellLayoutState
 * @memberOf module:components/root-shell/store/shell-layout.store
 */
export interface ShellLayoutState {
  right: {
    visibility: boolean;
    width: number;
    height: number;
    /** Width of the floating window, apart from the docked width. */
    floatingWidth: number;
    /** Height of the floating window, apart from the docked height. */
    floatingHeight: number;
    position: ShellRegionPosition;
    lastDocked: ShellDockPosition;
    floatingPosition: ShellPoint;
    expanded: boolean;
  };
  top: { visibility: boolean };
  main: { visibility: boolean; minWidth: number };
  bottom: { visibility: boolean; minWidth: number };
  footer: { visibility: boolean; height: number };
  absolute: { visibility: boolean };
}

/** Name the layout snapshot is persisted under (a scope key is appended when given). */
export const SHELL_LAYOUT_PERSIST_NAME = 'harness.shell-layout.v1';

/**
 * @description Default layout of the root shell.
 * @returns {ShellLayoutState} A fresh default snapshot.
 */
export function defaultShellLayout(): ShellLayoutState {
  return {
    right: {
      visibility: true,
      width: 320,
      height: 260,
      floatingWidth: 320,
      floatingHeight: 260,
      position: 'right',
      lastDocked: 'right',
      floatingPosition: { x: 96, y: 96 },
      expanded: false,
    },
    top: { visibility: true },
    main: { visibility: true, minWidth: 360 },
    bottom: { visibility: true, minWidth: 360 },
    footer: { visibility: false, height: 260 },
    absolute: { visibility: true },
  };
}

/**
 * @description Merges a rehydrated (possibly older or partial) snapshot over the defaults.
 * @param {unknown} stored - Snapshot read from persistence.
 * @returns {ShellLayoutState} A complete snapshot.
 */
export function normalizeShellLayout(stored: unknown): ShellLayoutState {
  const base = defaultShellLayout();
  if (!stored || typeof stored !== 'object') return base;
  const source = stored as Partial<Record<keyof ShellLayoutState, object>>;
  for (const key of Object.keys(base) as (keyof ShellLayoutState)[]) {
    const entry = source[key];
    if (entry && typeof entry === 'object') Object.assign(base[key], entry);
  }
  const right = source.right as Partial<ShellLayoutState['right']> | undefined;
  const hasFloatingWidth = typeof right?.floatingWidth === 'number' && Number.isFinite(right.floatingWidth);
  const hasFloatingHeight = typeof right?.floatingHeight === 'number' && Number.isFinite(right.floatingHeight);
  // Snapshots written before the floating size was split kept it in width/height.
  if (!hasFloatingWidth && Number.isFinite(base.right.width)) base.right.floatingWidth = base.right.width;
  if (!hasFloatingHeight && Number.isFinite(base.right.height)) base.right.floatingHeight = base.right.height;
  // Snapshots written while the footer was a 36px status bar.
  if (!(base.footer.height >= SHELL_FOOTER_MIN_HEIGHT)) base.footer.height = defaultShellLayout().footer.height;
  return base;
}

/**
 * @description Store definition of the shell layout.
 * @const shellLayoutStore
 * @memberOf module:components/root-shell/store/shell-layout.store
 */
export const shellLayoutStore = defineStore({
  init: defaultShellLayout,
  actions: {
    replace(draft: ShellLayoutState, next: ShellLayoutState) {
      Object.assign(draft, next);
    },
  },
  persist: SHELL_LAYOUT_PERSIST_NAME,
});
