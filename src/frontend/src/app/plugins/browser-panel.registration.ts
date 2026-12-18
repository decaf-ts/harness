/**
 * @module app/plugins/browser-panel.registration
 * @description Boot registration of the browser plugin UI contribution.
 * @summary Statically imports the browser plugin UI entry (so the panel and its `@Dynamic`
 * metadata are part of the client bundle) and registers `BrowserPanelComponent` as the
 * `browser.panel` entry of the `shell.sidebarRight` list slot.
 */
import type { SlotRegistry } from '@harness/slots';
import { BrowserPanelComponent } from '@decaf-ts/harness-browser/ui';

/**
 * @description Registers the browser panel into the shell right sidebar slot.
 * @param {SlotRegistry} registry - shell slot registry.
 * @returns {Function} registration disposer.
 * @function registerBrowserPanel
 */
export function registerBrowserPanel(registry: SlotRegistry): () => void {
  return registry.register({
    name: 'shell.sidebarRight',
    component: BrowserPanelComponent,
    // Mirrors BROWSER_PANEL_ID / BROWSER_PANEL_ORDER from @decaf-ts/harness-browser/shared.
    id: 'browser.panel',
    order: 100,
    label: 'Browser',
    registrant: 'browser-plugin',
  });
}
