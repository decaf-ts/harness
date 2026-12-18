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
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfLangToggleButtonComponent,
  DcfTooltipDirective,
  NgxMenuService,
} from '@decaf-ts/for-angular';
import { ThemeModeService } from '../../services/theme-mode.service';
import type { ThemeMode } from '../../services/theme-mode.service';
import type { IShellMenuFooterTheme } from './theme';
import { SHELL_MENU_FOOTER_THEME_OPTIONS, shellMenuFooterTheme } from './theme';

/**
 * @description App-level tools rendered in the left menu footer slot.
 * @class ShellMenuFooterComponent
 */
@Component({
  selector: 'app-shell-menu-footer',
  standalone: true,
  imports: [DcfButtonComponent, DcfIconComponent, DcfLangToggleButtonComponent, DcfTooltipDirective, TranslatePipe],
  templateUrl: './shell-menu-footer.component.html',
  styleUrl: './shell-menu-footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellMenuFooterComponent {
  /** Theme slots of the menu footer tools. */
  protected readonly theme: IShellMenuFooterTheme = shellMenuFooterTheme;
  /** Theme options in display order. */
  protected readonly themeOptions = SHELL_MENU_FOOTER_THEME_OPTIONS;
  /** Three-way theme preference service. */
  protected readonly themeMode = inject(ThemeModeService);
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
      return active ? this.theme.themeOptionActiveCollapsed : this.theme.themeOptionCollapsed;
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
    void this.router.navigateByUrl('/settings');
  }

  /**
   * @description Emits {@link ShellMenuFooterComponent.logoutEvent}.
   * @returns {void}
   */
  protected handleLogout(): void {
    this.logoutEvent.emit();
  }
}
