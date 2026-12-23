/**
 * @module harness-workspaces/shared/constants/sidebar
 * @description Allowed values of the sidebar settings.
 */

/** Collapsed sidebar presentation modes. */
export const SIDEBAR_COLLAPSE_MODES = ["icons", "hidden"] as const;
/** Collapsed sidebar presentation mode. */
export type SidebarCollapseMode = (typeof SIDEBAR_COLLAPSE_MODES)[number];

/** Sidebar header action display modes. */
export const SIDEBAR_ACTIONS_MODES = ["icons", "list"] as const;
/** Sidebar header action display mode. */
export type SidebarActionsMode = (typeof SIDEBAR_ACTIONS_MODES)[number];
