/**
 * @module ui/harness/right-panel/harness-right-panel-stub/harness-right-panel-stub.component
 * @description Placeholder tab content for right-panel entries whose plugin is not built yet.
 * @summary Shows an empty state telling the user the panel is not available yet. Used by the
 * launcher cards that mirror the reference panel (Files, Review, Sites, Side conversation)
 * until each one gets a real plugin component.
 * @class HarnessRightPanelStubComponent
 */
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DcfEmptyStateComponent, Dynamic } from '@decaf-ts/for-angular';
import { harnessRightPanelStubTheme } from './theme';
import type { IHarnessRightPanelStubTheme } from './theme';

@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-right-panel-stub',
  standalone: true,
  imports: [DcfEmptyStateComponent],
  templateUrl: './harness-right-panel-stub.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessRightPanelStubComponent {
  /** Tailwind class slots of the component. */
  readonly theme: IHarnessRightPanelStubTheme = harnessRightPanelStubTheme;
}
