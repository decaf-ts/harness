import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DcfTranslatePipe } from '@decaf-ts/for-angular';
import { IonRouterOutlet } from '@ionic/angular';
import { RootShellComponent } from '../components/root-shell/root-shell.component';
import { appTheme } from './app.theme';

@Component({
  selector: 'ngx-harness-root',
  standalone: true,
  imports: [RootShellComponent, DcfTranslatePipe, IonRouterOutlet],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  protected readonly theme = appTheme;
}
