/**
 * @module app/components/workspace-panel-stubs/workspace-panel-stubs.registration
 * @description Launcher cards for the right-panel plugins that are not built yet.
 * @summary Registers Files, Terminal, Review, Sites and Side conversation in the Workspace right
 * panel registry so the launcher matches the reference panel. Each opens
 * {@link WorkspacePanelStubComponent} until its plugin ships; replace the `component` then.
 */
import { registerRightPanelEntry } from '../../plugins/right-panel.registration';
import { WorkspacePanelStubComponent } from './workspace-panel-stub.component';

const STUBS: ReadonlyArray<readonly [id: string, icon: string, order: number]> = [
  ['files', 'folder-open', 20],
  ['terminal', 'terminal-2', 30],
  ['review', 'file-diff', 110],
  ['sites', 'world-www', 120],
  ['sideConversation', 'message', 130],
];

for (const [id, icon, order] of STUBS) {
  registerRightPanelEntry({
    id: `stub.${id}`,
    labelKey: `harness.workspace.rightPanel.${id}.label`,
    descriptionKey: `harness.workspace.rightPanel.${id}.description`,
    icon,
    order,
    registrant: 'workspace-panel-stubs',
    component: WorkspacePanelStubComponent,
  });
}
