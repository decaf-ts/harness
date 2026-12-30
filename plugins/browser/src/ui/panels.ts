/**
 * @module harness-browser/ui/panels
 * @description What the browser plugin adds to the application, declared with `@panel`.
 * @summary `BrowserPlugin` lists these classes and each host draws the slots it has. `components` holds the loader of the
 * component, so the panel is downloaded when it is first drawn. Nothing here may import a component.
 */
import type { RightPanelEntry } from "@decaf-ts/harness-side-panel/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { BROWSER_PANEL_ID, BROWSER_PANEL_ORDER } from "../shared/constants.js";
import { endSessionBrowser, hasSessionBrowser } from "./transport/feed.js";

/** The Browser card and tab of the right panel. */
@panel({
  id: BROWSER_PANEL_ID,
  pluginId: "browser",
  slot: "sidebar.right.pane.tab",
  title: "harness.workspace.rightPanel.browser.label",
  description: "harness.workspace.rightPanel.browser.description",
  order: BROWSER_PANEL_ORDER,
  component: "BrowserPanelComponent",
  props: { icon: "world", settingsKey: "browser", hostInputs: ["sessionId", "apiBaseUrl", "apiToken"] },
})
export class BrowserPanel {
  static readonly components = {
    BrowserPanelComponent: () => import("./components/panel/panel.component.js").then((m) => m.BrowserPanelComponent),
  };

  static readonly hooks: Pick<RightPanelEntry, "closed" | "restore"> = {
    // Closing the tab ends the browser of the session; a reload shows it again while the server has tabs.
    closed: (_key, { sessionId, apiBaseUrl, apiToken }) => {
      if (sessionId) void endSessionBrowser(apiBaseUrl, sessionId, apiToken);
    },
    restore: async ({ sessionId, apiBaseUrl, apiToken }) =>
      sessionId && (await hasSessionBrowser(apiBaseUrl, sessionId, apiToken)) ? [{}] : [],
  };
}
