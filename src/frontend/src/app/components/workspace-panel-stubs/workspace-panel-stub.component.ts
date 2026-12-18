/**
 * @module app/components/workspace-panel-stubs/workspace-panel-stub.component
 * @description Placeholder tab content for right-panel entries whose plugin is not built yet.
 * @summary Shows an empty state telling the user the panel is not available yet. Used by the
 * launcher cards that mirror the reference panel (Files, Terminal, Review, Sites, Side
 * conversation) until each one gets a real plugin component.
 * @class WorkspacePanelStubComponent
 */
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DcfEmptyStateComponent, Dynamic } from '@decaf-ts/for-angular';

@Dynamic()
@Component({
  selector: 'app-workspace-panel-stub',
  standalone: true,
  imports: [DcfEmptyStateComponent],
  template: `
    <div class="flex h-full w-full items-center justify-center p-6" data-testid="workspace-panel-stub">
      <ngx-decaf-empty-state
        [showIcon]="false"
        [title]="'harness.workspace.rightPanel.stub.title'"
        [subtitle]="'harness.workspace.rightPanel.stub.hint'"
      />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspacePanelStubComponent {}
