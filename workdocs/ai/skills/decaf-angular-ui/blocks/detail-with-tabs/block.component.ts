import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  DcfButtonComponent,
  DcfCardComponent,
  DcfContainerComponent,
  DcfEmptyStateComponent,
  DcfTabComponent,
} from '@decaf-ts/for-angular';

/**
 * Host that type-checks the `detail-with-tabs` template fragment against the library source.
 * Copy `template.html` and the members it reads.
 */
@Component({
  selector: 'ui-block-detail-with-tabs',
  standalone: true,
  imports: [DcfButtonComponent, DcfCardComponent, DcfContainerComponent, DcfEmptyStateComponent, DcfTabComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './template.html',
})
export class DetailWithTabsBlockComponent {
  readonly tabs = [
    { title: 'detail.tabs.overview', icon: 'ti-info-circle' },
    { title: 'detail.tabs.activity', icon: 'ti-history' },
    { title: 'detail.tabs.files', icon: 'ti-files' },
  ];
  readonly activeTab = signal(0);

  edit(): void {}
  exportRecord(): void {}
}
