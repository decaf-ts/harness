/**
 * @module app/plugins/terminal-panel.registration
 * @description Workspace terminal right panel registration.
 * @summary Registers the terminal entry (`terminal.panel`) in the Workspace right panel registry
 * with the `sessionId`, `workspaceId`, `apiBaseUrl`, `apiToken`, saved-state and instance-key host inputs and the hooks of the
 * terminal tabs (one tab per terminal, limit, close, pin menu, hourglass, restore); importing this module is enough to expose the
 * terminal card and tab in `ngx-decaf-harness-right-panel`.
 */
import { registerRightPanelEntry } from "@harness/ui";
import type { RightPanelEntry } from "@harness/ui";
import { TERMINAL_PANEL_HOOKS, TERMINAL_PANEL_ID } from "@decaf-ts/harness-terminal/ui/shell";

export { TERMINAL_PANEL_ID };

/** Terminal panel entry sort order of the Workspace right panel. */
export const TERMINAL_PANEL_ORDER = 30;

/** Terminal panel entry of the Workspace right panel. */
export const TERMINAL_PANEL_ENTRY: RightPanelEntry = {
  id: TERMINAL_PANEL_ID,
  labelKey: "harness.workspace.rightPanel.terminal.label",
  descriptionKey: "harness.workspace.rightPanel.terminal.description",
  icon: "terminal-2",
  order: TERMINAL_PANEL_ORDER,
  registrant: "workspace-terminal",
  loadComponent: () => import("@decaf-ts/harness-terminal/ui").then((ui) => ui.TerminalComponent),
  hostInputs: [
    "sessionId",
    "workspaceId",
    "apiBaseUrl",
    "apiToken",
    "savedState",
    "saveState",
    "instanceKey",
  ],
  ...TERMINAL_PANEL_HOOKS,
  pluginId: "terminal",
  settingsKey: "terminal",
};

registerRightPanelEntry(TERMINAL_PANEL_ENTRY);
