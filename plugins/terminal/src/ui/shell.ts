/**
 * @module harness-terminal/ui/shell
 * @description What the application needs from the terminal plugin at start
 * (`@decaf-ts/harness-terminal/ui/shell`).
 * @summary The full entry (`/ui`) carries the panel components; anything imported statically from it
 * lands in the first load of the client. Nothing here may import a component.
 */
export { DcfHarnessTerminalPanelService, TERMINAL_PANEL_HOOKS } from "./panel/terminal-panel.service";
export { TERMINAL_PANEL_ID } from "./panel/terminal-tabs";
