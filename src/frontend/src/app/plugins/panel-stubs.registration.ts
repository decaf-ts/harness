/**
 * @module app/plugins/panel-stubs.registration
 * @description Launcher cards for the right-panel plugins that are not built yet.
 * @summary Registers Sites and Side conversation in the side panel registry so the launcher matches the reference panel. Each opens the empty state of the library until its plugin ships; replace the `component` then.
 */
import { DcfEmptyStateComponent } from '@decaf-ts/for-angular';
import { registerRightPanelEntry } from '@decaf-ts/harness-side-panel/ui/shell';

const STUBS: readonly (readonly [id: string, icon: string, order: number])[] = [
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
    component: DcfEmptyStateComponent,
    data: {
      showIcon: false,
      title: 'harness.workspace.rightPanel.stub.title',
      subtitle: 'harness.workspace.rightPanel.stub.hint',
    },
  });
}
