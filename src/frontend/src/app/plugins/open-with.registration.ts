/**
 * @module app/plugins/open-with.registration
 * @description Open-with plugin topbar action registration.
 * @summary Statically imports the open-with plugin UI entry (so the split button and its
 * `@Dynamic` metadata are part of the client bundle) and registers the `open-with.action` entry
 * in the Workspace topbar registry with the host inputs it consumes.
 */
import { OpenWithButtonComponent } from '@decaf-ts/harness-open-with/ui';
import { registerWorkspaceTopbarEntry } from './workspace-topbar.registration';
import type { WorkspaceTopbarEntry } from './workspace-topbar.registration';

export { OpenWithButtonComponent };

/** Open-with topbar entry id. */
export const OPEN_WITH_TOPBAR_ENTRY_ID = 'open-with.action';
/** Open-with topbar entry sort order. */
export const OPEN_WITH_TOPBAR_ENTRY_ORDER = 100;

/** Open-with action entry of the Workspace topbar. */
export const OPEN_WITH_TOPBAR_ENTRY: WorkspaceTopbarEntry = {
  id: OPEN_WITH_TOPBAR_ENTRY_ID,
  order: OPEN_WITH_TOPBAR_ENTRY_ORDER,
  registrant: 'open-with-plugin',
  component: OpenWithButtonComponent,
  hostInputs: ['workspaceId', 'workspacePath', 'defaultEditor', 'apiBaseUrl', 'apiToken'],
};

registerWorkspaceTopbarEntry(OPEN_WITH_TOPBAR_ENTRY);
