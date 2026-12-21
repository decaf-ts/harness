/**
 * @module app/components/shell-menu-footer/theme
 * @description Tailwind class slots and theme options of the shell menu footer tools.
 */
import type { DcfLangToggleButtonComponent } from "@decaf-ts/for-angular";
import type { ThemeMode } from "../../services/theme-mode.service";

/** Theme override accepted by the library language toggle `theme` input. */
type LangToggleThemeInput = NonNullable<
  ReturnType<DcfLangToggleButtonComponent["theme"]>
>;

/**
 * @description Collapsed language toggle theme override.
 * @summary Replaces the library `langToggleTheme.icon` classes (`!p-0 !w-10 !h-10`), whose
 * layered `!important` utilities would beat `menu.css`'s unlayered 36px collapsed rule, so the
 * language control renders as the same 36px square as the other collapsed footer controls.
 * @const shellMenuFooterLangToggleTheme
 * @type {LangToggleThemeInput}
 * @memberOf module:app/components/shell-menu-footer/theme
 */
export const shellMenuFooterLangToggleTheme = {
  icon: "text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)]",
} as LangToggleThemeInput;

/**
 * @description One option of the three-way theme control.
 * @property {ThemeMode} mode - Preference applied when selected.
 * @property {string} labelKey - Translation key of the visible and accessible label.
 * @property {string} icon - Tabler icon name.
 * @interface ShellMenuFooterThemeOption
 * @memberOf module:app/components/shell-menu-footer/theme
 */
export interface ShellMenuFooterThemeOption {
  readonly mode: ThemeMode;
  readonly labelKey: string;
  readonly icon: string;
}

/**
 * @description Theme options in display order.
 * @const SHELL_MENU_FOOTER_THEME_OPTIONS
 * @type {readonly ShellMenuFooterThemeOption[]}
 * @memberOf module:app/components/shell-menu-footer/theme
 */
export const SHELL_MENU_FOOTER_THEME_OPTIONS: readonly ShellMenuFooterThemeOption[] =
  [
    { mode: "light", labelKey: "shell.menuFooter.themeLight", icon: "sun" },
    { mode: "dark", labelKey: "shell.menuFooter.themeDark", icon: "moon" },
    {
      mode: "system",
      labelKey: "shell.menuFooter.themeSystem",
      icon: "device-desktop",
    },
  ];

/**
 * @description Tailwind class slots of the shell menu footer tools.
 * @property {string} bar - Expanded tools column inside the menu footer, on the solid menu surface.
 * @property {string} barCollapsed - Collapsed rail tools column, on the solid menu surface.
 * @property {string} themeGroup - Expanded three-way theme option group.
 * @property {string} themeGroupCollapsed - Collapsed rail three-way theme group.
 * @property {string} themeOption - Inactive expanded theme option button.
 * @property {string} themeOptionActive - Selected expanded theme option button.
 * @property {string} themeOptionCollapsed - Inactive collapsed theme option button.
 * @property {string} themeOptionActiveCollapsed - Selected collapsed theme option button.
 * @property {string} language - Language toggle wrapper when expanded.
 * @property {string} languageCollapsed - Language toggle wrapper in the collapsed rail.
 * @property {string} action - Expanded settings and logout rows.
 * @property {string} actionCollapsed - Collapsed settings and logout buttons.
 * @interface IShellMenuFooterTheme
 * @memberOf module:app/components/shell-menu-footer/theme
 */
export interface IShellMenuFooterTheme {
  readonly bar: string;
  readonly barCollapsed: string;
  readonly themeGroup: string;
  readonly themeGroupCollapsed: string;
  readonly themeOption: string;
  readonly themeOptionActive: string;
  readonly themeOptionCollapsed: string;
  readonly themeOptionActiveCollapsed: string;
  readonly language: string;
  readonly languageCollapsed: string;
  readonly action: string;
  readonly actionCollapsed: string;
}

/**
 * @description Theme of the shell menu footer tools.
 * @const shellMenuFooterTheme
 * @type {IShellMenuFooterTheme}
 * @memberOf module:app/components/shell-menu-footer/theme
 */
export const shellMenuFooterTheme = {
  bar: "flex flex-col gap-1 bg-[var(--dcf-harness-bg)] px-3 pb-1 text-sm text-[var(--dcf-harness-fg-muted)]",
  barCollapsed:
    "flex flex-col items-center gap-1 bg-[var(--dcf-harness-bg)] px-2 pb-1 text-sm text-[var(--dcf-harness-fg-muted)]",
  themeGroup: "flex ",
  themeGroupCollapsed: "flex flex-col items-center gap-1",
  themeOption:
    "dcf-touch-target inline-flex flex-1 shrink-0 cursor-pointer items-center justify-center rounded-md p-1.5 text-xs font-medium text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  themeOptionActive:
    "dcf-touch-target inline-flex flex-1 shrink-0 cursor-pointer items-center justify-center rounded-md bg-[var(--dcf-harness-interactive-active)] p-1.5 text-xs font-semibold text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  themeOptionCollapsed:
    "dcf-touch-target inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  themeOptionActiveCollapsed:
    "dcf-touch-target inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  language: "w-full",
  languageCollapsed: "flex justify-center",
  action:
    "dcf-touch-target flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-theme-sm font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  actionCollapsed:
    "dcf-touch-target flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
} as const satisfies IShellMenuFooterTheme;
