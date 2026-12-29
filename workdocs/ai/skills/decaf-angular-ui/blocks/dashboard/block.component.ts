import { ChangeDetectionStrategy, Component, Signal, signal } from '@angular/core';
import {
  DcfBadgeComponent,
  DcfCardComponent,
  DcfCardTitleComponent,
  DcfColComponent,
  DcfContainerComponent,
  DcfGridComponent,
  DcfProgressComponent,
} from '@decaf-ts/for-angular';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Host that type-checks the `dashboard` template fragment against the library source.
 * Copy `template.html`, not this component, into a Decaf page model or Ionic page.
 */
@Component({
  selector: 'ui-block-dashboard',
  standalone: true,
  imports: [
    DcfBadgeComponent,
    DcfCardComponent,
    DcfCardTitleComponent,
    DcfColComponent,
    DcfContainerComponent,
    DcfGridComponent,
    DcfProgressComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './template.html',
})
export class DashboardBlockComponent {
  readonly revenueProgress: Signal<number> = signal(72);
  readonly ordersProgress: Signal<number> = signal(48);
}
