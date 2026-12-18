import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DcfTranslatePipe } from '@decaf-ts/for-angular';
import { IonRouterOutlet } from '@ionic/angular';
import { RootShellComponent } from '../components/root-shell/root-shell.component';
import { ShellSlotDirective } from '../components/root-shell/slot.directive';
import { ShellMenuFooterComponent } from './components/shell-menu-footer/shell-menu-footer.component';
import { appTheme } from './app.theme';
import { MenuService } from './services/menu.service';

@Component({
  selector: 'ngx-harness-root',
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective, ShellMenuFooterComponent, DcfTranslatePipe, IonRouterOutlet],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  protected readonly theme = appTheme;
  protected readonly menuService = inject(MenuService);

  /**
   * @description Handles the shell logout action.
   * @summary TODO(auth): call the future auth/logout handler here; no auth service exists yet.
   * @returns {void}
   */
  protected handleLogout(): void {
    // TODO(auth): clear the session and navigate to /login once the auth flow lands.
  }
}
