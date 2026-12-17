import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DcfShellComponent } from '@decaf-ts/for-angular';

@Component({
  selector: 'ngx-harness-root',
  standalone: true,
  imports: [DcfShellComponent],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {}
