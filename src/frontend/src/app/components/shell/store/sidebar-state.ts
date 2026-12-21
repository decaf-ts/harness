/**
 * @module components/root-shell/store/sidebar-state
 * @description Persisted sidebar choice of the user (collapsed rail, expanded or pinned).
 * @summary Written only on user toggles, never on the state a page applies on entry.
 */

/** Stored sidebar choice. */
export interface SidebarState {
  collapsed: boolean;
  fixed: boolean;
}

const KEY = 'harness.shell-sidebar.v1';

/** Reads the stored choice; `null` when none or storage is unavailable. */
export function loadSidebarState(): SidebarState | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<SidebarState> | null;
    return typeof value?.collapsed === 'boolean' && typeof value.fixed === 'boolean'
      ? { collapsed: value.collapsed, fixed: value.fixed }
      : null;
  } catch {
    return null;
  }
}

/** Stores the choice; ignored when storage is unavailable. */
export function saveSidebarState(state: SidebarState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Private mode or quota: the choice just does not survive the reload.
  }
}
