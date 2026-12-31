/**
 * @module app/components/shell-menu-footer
 * @description Tools rendered in the root shell left menu footer.
 * @summary Renders the app-level controls in the fixed order: three-way theme preference
 * (`light`, `dark`, `system`), library language toggle, settings navigation and logout. Every
 * control is a library component; the theme preference lives in {@link DcfHarnessThemeModeComponent} and
 * the collapsed rail state is read from {@link NgxMenuService} so the footer switches to
 * icon-only controls when the menu rail collapses.
 * @class ShellMenuFooterComponent
 * @memberOf module:app/components/shell-menu-footer
 */
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NgTemplateOutlet } from "@angular/common";
import { NavigationEnd, Router } from "@angular/router";
import { filter, map } from "rxjs";
import { TranslatePipe } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfLangToggleButtonComponent,
  NgxMenuService,
} from "@decaf-ts/for-angular";
import { DcfHarnessThemeModeComponent, menuFooterActions } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessAuthService, signOutAccount } from "@decaf-ts/harness-core/ui/shell";
import type { IShellMenuFooterTheme } from "./theme";
import {
  shellMenuFooterLangToggleTheme,
  shellMenuFooterTheme,
  shellMenuFooterThemeModeTheme,
} from "./theme";

/**
 * @description App-level tools rendered in the left menu footer slot.
 * @class ShellMenuFooterComponent
 */
@Component({
  selector: "app-shell-menu-footer",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessThemeModeComponent,
    DcfIconComponent,
    DcfLangToggleButtonComponent,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: "./shell-menu-footer.component.html",
  styleUrl: "./shell-menu-footer.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellMenuFooterComponent {
  /** Theme slots of the menu footer tools. */
  readonly theme: IShellMenuFooterTheme = shellMenuFooterTheme;
  /** Theme override for the library language toggle (drops the `!w-10 !h-10` icon classes). */
  readonly langToggleTheme = shellMenuFooterLangToggleTheme;
  /** Look of the theme mode group inside the menu. */
  readonly themeModeTheme = shellMenuFooterThemeModeTheme;
  /** Shared menu state; `collapsed()` drives the icon-only rail presentation. */
  private readonly menuService = inject(NgxMenuService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly auth = inject(DcfHarnessAuthService);

  /** Whether there is a session or a saved token: the sign-out button shows only then. */
  protected readonly signedIn = this.auth.signedIn;

  /** Icon buttons the plugins put on the line of Log out. */
  protected readonly actions = menuFooterActions;

  /** Whether the menu rail is currently collapsed. */
  protected readonly collapsed = this.menuService.collapsed;

  /** Current route path, without query or fragment. */
  private readonly path = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.split(/[?#]/)[0])
    ),
    { initialValue: this.router.url.split(/[?#]/)[0] }
  );
  /** Route section: Settings keeps only logout, Workspace theme, settings and logout, others every control. */
  private readonly section = computed(() => {
    const path = this.path();
    if (path.startsWith("/settings")) return "settings";
    if (path.startsWith("/workspace")) return "workspace";
    return "default";
  });
  /** Theme control after the route rule. */
  readonly themeShown = computed(
    () => this.section() !== "settings"
  );
  /** Language control after the route rule. */
  protected readonly languageShown = computed(
    () => this.section() === "default"
  );
  /** Settings button after the route rule (hidden only in Settings itself). */
  protected readonly settingsShown = computed(
    () => this.section() !== "settings"
  );

  /**
   * @description Expands the rail before the language dropdown opens when collapsed.
   * @returns {void}
   */
  protected handleLanguageClick(): void {
    if (this.collapsed()) {
      this.menuService.collapsed.set(false);
    }
  }

  /**
   * @description Opens the page of a plugin action.
   * @param {string} route - route of the action.
   * @returns {void}
   */
  protected handleAction(route: string): void {
    void this.router.navigateByUrl(route);
  }

  /**
   * @description Navigates to the settings page.
   * @returns {void}
   */
  protected handleSettings(): void {
    void this.router.navigateByUrl("/settings");
  }

  /**
   * @description Signs out through the core handler: ends the session, clears the saved token and shows the login screen.
   * @returns {void}
   */
  protected handleLogout(): void {
    void signOutAccount(this.injector);
  }
}
