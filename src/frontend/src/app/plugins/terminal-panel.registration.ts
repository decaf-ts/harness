/**
 * @module app/plugins/terminal-panel.registration
 * @description Workspace terminal right panel registration.
 * @summary Registers the terminal entry (`terminal.panel`) in the Workspace right panel registry
 * with the `sessionId`, `apiBaseUrl` and `apiToken` host inputs; importing this module is enough to expose the
 * terminal card and tab in `ngx-decaf-harness-right-panel`.
 */
import { registerRightPanelEntry } from "@harness/ui";
import type { RightPanelEntry } from "@harness/ui";
import { TerminalComponent } from "@decaf-ts/harness-terminal/ui";

export { TerminalComponent };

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
  component: TerminalComponent,
  hostInputs: ["sessionId", "apiBaseUrl", "apiToken"],
};

registerRightPanelEntry(TERMINAL_PANEL_ENTRY);
