/**
 * @module app/plugins/browser-panel.registration
 * @description Browser plugin UI slot declaration.
 * @summary Statically imports the browser plugin UI entry (so the panel and its `@Dynamic`
 * metadata are part of the client bundle) and exports the component with the registry options of
 * its `browser.panel` entry in the `right` list slot. A page model fills the slot with
 * `@uislot(BrowserPanelComponent, "right", undefined, BROWSER_PANEL_SLOT_OPTIONS)` so the panel
 * mounts only with that page.
 */
import type { UiSlotOptions } from '../slots/slot.decorator';
import { BrowserPanelComponent } from '@decaf-ts/harness-browser/ui';

export { BrowserPanelComponent };

/** Registry entry fields of the browser panel; mirrors BROWSER_PANEL_ID / BROWSER_PANEL_ORDER of the plugin shared entry. */
export const BROWSER_PANEL_SLOT_OPTIONS: UiSlotOptions = {
  id: 'browser.panel',
  order: 100,
  label: 'Browser',
  registrant: 'browser-plugin',
};
