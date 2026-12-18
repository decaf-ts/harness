/**
 * @module app/plugins/browser-panel.registration
 * @description Browser plugin UI contribution descriptor.
 * @summary Statically imports the browser plugin UI entry (so the panel and its `@Dynamic`
 * metadata are part of the client bundle) and declares `BrowserPanelComponent` as the
 * `browser.panel` entry of the `shell.sidebarRight` list slot. The page model contributes it
 * to the right shell region through `@slotContribution()` so the panel mounts only with that page.
 */
import type { SlotContribution } from '../slots/slot.decorator';
import { BrowserPanelComponent } from '@decaf-ts/harness-browser/ui';

/**
 * @description Contribution of the browser panel to the page right region (`shell.sidebarRight`).
 * @type {SlotContribution}
 */
export const browserPanelContribution: SlotContribution = {
  slot: 'right',
  component: BrowserPanelComponent,
  // Mirrors BROWSER_PANEL_ID / BROWSER_PANEL_ORDER from @decaf-ts/harness-browser/shared.
  id: 'browser.panel',
  order: 100,
  label: 'Browser',
  registrant: 'browser-plugin',
};
