/**
 * @module app/components/shell-menu-footer
 * @description Tools rendered in the root shell left menu footer.
 * @summary Renders the app-level controls in the fixed order: three-way theme preference
 * (`light`, `dark`, `system`), library language toggle, settings navigation and logout. Every
 * control is a library component; the theme preference lives in {@link ThemeModeService} and
 * the collapsed rail state is read from {@link NgxMenuService} so the footer switches to
 * icon-only controls when the menu rail collapses.
 * @class ShellMenuFooterComponent
 * @memberOf module:app/components/shell-menu-footer
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import { filter, map } from "rxjs";
import { TranslatePipe } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfLangToggleButtonComponent,
  DcfTooltipDirective,
  NgxMenuService,
} from "@decaf-ts/for-angular";
import { ThemeModeService } from "../../services/theme-mode.service";
import type { ThemeMode } from "../../services/theme-mode.service";
import type { IShellMenuFooterTheme } from "./theme";
import {
  SHELL_MENU_FOOTER_THEME_OPTIONS,
  shellMenuFooterLangToggleTheme,
  shellMenuFooterTheme,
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
    DcfIconComponent,
    DcfLangToggleButtonComponent,
    DcfTooltipDirective,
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
  /** Theme options in display order. */
  readonly themeOptions = SHELL_MENU_FOOTER_THEME_OPTIONS;
  /** Three-way theme preference service. */
  readonly themeMode = inject(ThemeModeService);
  /** Shared menu state; `collapsed()` drives the icon-only rail presentation. */
  private readonly menuService = inject(NgxMenuService);
  private readonly router = inject(Router);

  /** Whether the menu rail is currently collapsed. */
  protected readonly collapsed = this.menuService.collapsed;

  /** Whether the theme control renders. */
  readonly showTheme = input(true);
  /** Whether the language control renders. */
  readonly showLanguage = input(true);
  /** Whether the settings button renders. */
  readonly showSettings = input(true);
  /** Whether the logout button renders. */
  readonly showLogout = input(true);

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
    () => this.showTheme() && this.section() !== "settings"
  );
  /** Language control after the route rule. */
  protected readonly languageShown = computed(
    () => this.showLanguage() && this.section() === "default"
  );
  /** Settings button after the route rule (hidden only in Settings itself). */
  protected readonly settingsShown = computed(
    () => this.showSettings() && this.section() !== "settings"
  );

  /** Emitted when the logout button is clicked. */
  readonly logoutEvent = output<void>();

  /**
   * @description Class list for one theme option button.
   * @param {ThemeMode} mode - Option represented by the button.
   * @return {string} Active or inactive class string for the current rail state.
   */
  protected themeOptionClass(mode: ThemeMode): string {
    const active = this.themeMode.mode() === mode;
    if (this.collapsed()) {
      return active
        ? this.theme.themeOptionActiveCollapsed
        : this.theme.themeOptionCollapsed;
    }
    return active ? this.theme.themeOptionActive : this.theme.themeOption;
  }

  /**
   * @description Applies the selected theme preference.
   * @param {ThemeMode} mode - Target preference.
   * @returns {void}
   */
  protected handleThemeMode(mode: ThemeMode): void {
    void this.themeMode.setMode(mode);
  }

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
   * @description Navigates to the settings page.
   * @returns {void}
   */
  protected handleSettings(): void {
    void this.router.navigateByUrl("/settings");
  }

  /**
   * @description Emits {@link ShellMenuFooterComponent.logoutEvent}.
   * @returns {void}
   */
  protected handleLogout(): void {
    this.logoutEvent.emit();
  }
}
