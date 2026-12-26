import { describe, expect, it } from 'vitest';
import {
  OpenWithButtonComponent,
  OPEN_WITH_TOPBAR_ENTRY,
  OPEN_WITH_TOPBAR_ENTRY_ID,
  OPEN_WITH_TOPBAR_ENTRY_ORDER,
} from './open-with.registration';
import { workspaceTopbarEntries } from '@harness/ui';

describe('open-with topbar registration', () => {
  it('registers the open-with split button in the workspace topbar registry', async () => {
    expect(OPEN_WITH_TOPBAR_ENTRY).toMatchObject({
      id: OPEN_WITH_TOPBAR_ENTRY_ID,
      order: OPEN_WITH_TOPBAR_ENTRY_ORDER,
      hostInputs: ['workspaceId', 'workspacePath', 'defaultEditor', 'apiBaseUrl', 'apiToken'],
    });
    expect(await OPEN_WITH_TOPBAR_ENTRY.loadComponent?.()).toBe(OpenWithButtonComponent);
    expect(workspaceTopbarEntries().some((entry) => entry.id === OPEN_WITH_TOPBAR_ENTRY_ID)).toBe(true);
  });
});
