/**
 * @module app/plugins/browser-panel.registration
 * @description Browser plugin right panel registration.
 * @summary The panel is loaded with its first tab; only the light `ui/shell` entry is part of the
 * first load. Registers the `browser.panel` entry in the
 * Workspace right panel registry. Importing this module is enough to expose the browser card and
 * tab in `ngx-decaf-harness-right-panel`. The host gives it the session, its workspace, the address
 * of the server and the token of its requests.
 */
import { endSessionBrowser, hasSessionBrowser } from '@decaf-ts/harness-browser/ui/shell';
import { registerRightPanelEntry } from '@harness/ui';
import type { RightPanelEntry } from '@harness/ui';

/** Browser panel entry of the Workspace right panel; mirrors BROWSER_PANEL_ID / BROWSER_PANEL_ORDER of the plugin shared entry. */
export const BROWSER_PANEL_ENTRY: RightPanelEntry = {
  id: 'browser.panel',
  labelKey: 'harness.workspace.rightPanel.browser.label',
  descriptionKey: 'harness.workspace.rightPanel.browser.description',
  icon: 'world',
  order: 100,
  registrant: 'browser-plugin',
  loadComponent: () => import('@decaf-ts/harness-browser/ui').then((ui) => ui.BrowserPanelComponent),
  hostInputs: ['sessionId', 'apiBaseUrl', 'apiToken'],
  // Closing the tab ends the browser of the session; a reload shows it again while the server has tabs.
  closed: (_key, { sessionId, apiBaseUrl, apiToken }) => {
    if (sessionId) void endSessionBrowser(apiBaseUrl, sessionId, apiToken);
  },
  restore: async ({ sessionId, apiBaseUrl, apiToken }) =>
    sessionId && (await hasSessionBrowser(apiBaseUrl, sessionId, apiToken)) ? [{}] : [],
  pluginId: 'browser',
  settingsKey: 'browser',
};

registerRightPanelEntry(BROWSER_PANEL_ENTRY);
