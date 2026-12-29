import { ChangeDetectionStrategy, Component, Signal, signal } from '@angular/core';
import {
  DcfCardComponent,
  DcfEmptyStateComponent,
  DcfLoadingComponent,
  DcfSpinnerComponent,
} from '@decaf-ts/for-angular';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Host that type-checks the `empty-and-loading-states` template fragment against the library source.
 * Copy `template.html`, not this component, into a Decaf page model or Ionic page.
 */
@Component({
  selector: 'ui-block-empty-and-loading-states',
  standalone: true,
  imports: [DcfCardComponent, DcfEmptyStateComponent, DcfLoadingComponent, DcfSpinnerComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './template.html',
})
export class EmptyAndLoadingStatesBlockComponent {
  /** First load of the view: inline spinner. */
  readonly loading: Signal<boolean> = signal(false);
  /** A blocking write in progress: full-screen overlay. */
  readonly saving: Signal<boolean> = signal(false);
  readonly items: Signal<readonly string[]> = signal<readonly string[]>([]);

  create(): void {}
}
