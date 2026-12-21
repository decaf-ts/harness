/**
 * @module app/components/workspace-terminal/workspace-terminal.registration
 * @description Workspace terminal right panel registration.
 * @summary Registers the terminal entry (`terminal.panel`) in the Workspace right panel registry
 * with the `sessionId` and `apiBaseUrl` host inputs; importing this module is enough to expose the
 * terminal card and tab in `app-workspace-right-panel`.
 */
import { registerRightPanelEntry } from "../../plugins/right-panel.registration";
import type { RightPanelEntry } from "../../plugins/right-panel.registration";
import { WorkspaceTerminalComponent } from "./workspace-terminal.component";

export { WorkspaceTerminalComponent };

/** Terminal panel entry id of the Workspace right panel. */
export const TERMINAL_PANEL_ID = "terminal.panel";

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
  component: WorkspaceTerminalComponent,
  hostInputs: ["sessionId", "apiBaseUrl"],
};

registerRightPanelEntry(TERMINAL_PANEL_ENTRY);
