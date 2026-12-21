/**
 * @module app/plugins/panel-stubs.registration
 * @description Launcher cards for the right-panel plugins that are not built yet.
 * @summary Registers Files, Review, Sites and Side conversation in the Workspace right panel
 * registry so the launcher matches the reference panel. Each opens
 * {@link HarnessRightPanelStubComponent} until its plugin ships; replace the `component` then.
 */
import { registerRightPanelEntry, HarnessRightPanelStubComponent } from '@harness/ui';

const STUBS: ReadonlyArray<readonly [id: string, icon: string, order: number]> = [
  ['files', 'folder-open', 20],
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
    registrant: 'panel-stubs',
    component: HarnessRightPanelStubComponent,
  });
}
