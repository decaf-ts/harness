/**
 * @module app/plugins/inspector-panel.registration
 * @description Workspace inspector right panel registration.
 * @summary Registers the inspector entry (`workspace.inspector`) in the Workspace right panel
 * registry; importing this module is enough to expose the inspector card and tab in
 * `ngx-decaf-harness-right-panel`.
 */
import { registerRightPanelEntry } from '@harness/ui';
import type { RightPanelEntry } from '@harness/ui';
import { HarnessWorkspaceInspectorComponent } from '@harness/ui';

export { HarnessWorkspaceInspectorComponent };

/** Inspector entry of the Workspace right panel. */
export const WORKSPACE_INSPECTOR_ENTRY: RightPanelEntry = {
  id: 'workspace.inspector',
  labelKey: 'harness.workspace.inspector.title',
  descriptionKey: 'harness.workspace.rightPanel.inspector.description',
  icon: 'layout-sidebar-right',
  order: 10,
  registrant: 'workspace-inspector',
  component: HarnessWorkspaceInspectorComponent,
};

registerRightPanelEntry(WORKSPACE_INSPECTOR_ENTRY);
