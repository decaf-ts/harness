import { describe, expect, it, vi } from 'vitest';
import { rightPanelEntries } from '@harness/ui';
import { BrowserPanelComponent } from '@decaf-ts/harness-browser/ui';
import { BROWSER_PANEL_ENTRY } from './browser-panel.registration';

// The panel has its own specs beside its source; here only its registration matters.
vi.mock('@decaf-ts/harness-browser/ui', () => ({ BrowserPanelComponent: class {} }));
vi.mock('@decaf-ts/harness-browser/ui/shell', () => ({ endSessionBrowser: vi.fn(), hasSessionBrowser: vi.fn() }));

describe('browser panel registration', () => {
  it('registers the panel with the session, the server and the token of the host', async () => {
    expect(await BROWSER_PANEL_ENTRY.loadComponent!()).toBe(BrowserPanelComponent);
    expect(rightPanelEntries().filter((entry) => entry.id === 'browser.panel')).toEqual([BROWSER_PANEL_ENTRY]);
    expect(BROWSER_PANEL_ENTRY).toMatchObject({
      hostInputs: ['sessionId', 'apiBaseUrl', 'apiToken'],
    });
  });
});
