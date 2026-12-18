import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { DcfTranslatePipe } from "@decaf-ts/for-angular";
import { IonRouterOutlet } from "@ionic/angular";
import { ShellMenuFooterComponent } from "./components/menu-footer/shell-menu-footer.component";
import { appTheme } from "./app.theme";
import { MenuService } from "./services/menu.service";
import { ShellSlotDirective } from "./components/shell/slot.directive";
import { RootShellComponent } from "./components/shell/root-shell.component";

@Component({
  selector: "ngx-harness-root",
  standalone: true,
  imports: [
    RootShellComponent,
    ShellSlotDirective,
    ShellMenuFooterComponent,
    DcfTranslatePipe,
    IonRouterOutlet,
  ],
  templateUrl: "./app.component.html",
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
