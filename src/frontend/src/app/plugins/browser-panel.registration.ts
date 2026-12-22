/**
 * @module app/plugins/browser-panel.registration
 * @description Browser plugin right panel registration.
 * @summary Statically imports the browser plugin UI entry (so the panel and its `@Dynamic`
 * metadata are part of the client bundle) and registers the `browser.panel` entry in the
 * Workspace right panel registry. Importing this module is enough to expose the browser card and
 * tab in `ngx-decaf-harness-right-panel`. The host gives it the session, the address of the server
 * and the token of its requests.
 */
import { BrowserPanelComponent } from '@decaf-ts/harness-browser/ui';
import { registerRightPanelEntry } from '@harness/ui';
import type { RightPanelEntry } from '@harness/ui';

export { BrowserPanelComponent };

/** Browser panel entry of the Workspace right panel; mirrors BROWSER_PANEL_ID / BROWSER_PANEL_ORDER of the plugin shared entry. */
export const BROWSER_PANEL_ENTRY: RightPanelEntry = {
  id: 'browser.panel',
  labelKey: 'harness.workspace.rightPanel.browser.label',
  descriptionKey: 'harness.workspace.rightPanel.browser.description',
  icon: 'world',
  order: 100,
  registrant: 'browser-plugin',
  component: BrowserPanelComponent,
  hostInputs: ['sessionId', 'apiBaseUrl', 'apiToken'],
};

registerRightPanelEntry(BROWSER_PANEL_ENTRY);
