/**
 * @module harness-terminal/ui/panels
 * @description What the terminal plugin adds to the application, declared with `@panel`.
 * @summary `TerminalPlugin` lists the class and each host draws the slots it has. `components` holds
 * the loader of the component the class names, so the screen is downloaded when it is first drawn.
 * Nothing here may import a component.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { TERMINAL_PANEL_HOOKS } from "./panel/terminal-panel.service";
import { TERMINAL_PANEL_ID } from "./panel/terminal-tabs";

/** The terminal card, with one tab per terminal. */
@panel({
  id: TERMINAL_PANEL_ID,
  pluginId: "terminal",
  slot: "sidebar.right.pane.tab",
  title: "harness.workspace.rightPanel.terminal.label",
  description: "harness.workspace.rightPanel.terminal.description",
  order: 30,
  component: "TerminalComponent",
  props: {
    icon: "terminal-2",
    settingsKey: "terminal",
    hostInputs: ["sessionId", "workspaceId", "apiBaseUrl", "apiToken", "savedState", "saveState", "instanceKey"],
  },
})
export class TerminalPanel {
  static readonly components = {
    TerminalComponent: () => import("./components/terminal/terminal.component").then((m) => m.TerminalComponent),
  };
  /** New tab, limit, close, tab menu, badge and restore: functions, so they do not fit in `props`. */
  static readonly hooks = TERMINAL_PANEL_HOOKS;
}

/** The terminal of the bottom part of the Workspace page: one per workspace, with no tab. */
@panel({
  id: "terminal.bottom",
  pluginId: "terminal",
  slot: "workspace.dock.bottom",
  title: "harness.workspace.rightPanel.terminal.label",
  component: "TerminalComponent",
  props: {
    settingsKey: "terminal",
    hostInputs: ["sessionId", "workspaceId", "apiBaseUrl", "apiToken", "instanceKey", "takeFocus"],
  },
})
export class TerminalBottomPanel {
  static readonly components = TerminalPanel.components;
}
