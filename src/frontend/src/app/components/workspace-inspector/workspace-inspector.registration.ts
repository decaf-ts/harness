/**
 * @module app/components/workspace-inspector/workspace-inspector.registration
 * @description Workspace inspector right panel registration.
 * @summary Registers the inspector entry (`workspace.inspector`) in the Workspace right panel
 * registry; importing this module is enough to expose the inspector card and tab in
 * `app-workspace-right-panel`.
 */
import { registerRightPanelEntry } from '../../plugins/right-panel.registration';
import type { RightPanelEntry } from '../../plugins/right-panel.registration';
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
