/**
 * @module harness-workspaces/shared/constants/sidebar
 * @description Allowed values of the sidebar settings.
 */

/** Sidebar header action display modes. */
export const SIDEBAR_ACTIONS_MODES = ["icons", "list"] as const;
/** Sidebar header action display mode. */
export type SidebarActionsMode = (typeof SIDEBAR_ACTIONS_MODES)[number];
