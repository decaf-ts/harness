/**
 * @module app/components/shell-menu-footer/theme
 * @description Tailwind class slots of the shell menu footer tools.
 */
import type { DcfLangToggleButtonComponent } from "@decaf-ts/for-angular";

/** Theme override accepted by the library language toggle `theme` input. */
type LangToggleThemeInput = NonNullable<
  ReturnType<DcfLangToggleButtonComponent["theme"]>
>;

/**
 * @description Language toggle theme override.
 * @summary Makes the toggle of the library a footer row (or a rail square) like the other controls of the footer. The
 * toggle is not `unstyled`, so the utilities that compete with those of the library button are `!important`, and so is
 * the size of its glyph, which the library sets inline.
 * @const shellMenuFooterLangToggleTheme
 * @type {LangToggleThemeInput}
 * @memberOf module:app/components/shell-menu-footer/theme
 */
export const shellMenuFooterLangToggleTheme = {
  full: "h-(--dcf-control-height) w-full justify-between! gap-2 px-2.5! rounded-lg! text-menu-muted! hover:bg-menu-hover! hover:text-menu-text! focus-visible:ring-inset focus-visible:ring-menu-text! focus-visible:ring-offset-0! [&_svg]:size-[calc(var(--dcf-control-height)*7/18)]!",
  icon: "p-0! rounded-lg! text-menu-muted! hover:bg-menu-hover! hover:text-menu-text! focus-visible:ring-inset focus-visible:ring-menu-text! focus-visible:ring-offset-0! [&_svg]:size-[calc(var(--dcf-control-height)*4/9)]!",
} as LangToggleThemeInput;

/**
 * @description Theme mode group as footer controls of the menu.
 * @summary Passed to `ngx-decaf-harness-theme-mode` here only: the settings page keeps the look of the component. The
 * glyph size is `!important` because the library sets it inline.
 * @const shellMenuFooterThemeModeTheme
 * @type {IHarnessThemeModeTheme}
 * @memberOf module:app/components/shell-menu-footer/theme
 */
export const shellMenuFooterThemeModeTheme = {
  group: "flex",
  groupCollapsed: "flex w-full flex-col items-center gap-1",
  option: "inline-flex h-(--dcf-control-height) shrink-0 cursor-pointer items-center justify-center rounded-lg w-(--dcf-control-height) text-menu-muted hover:bg-menu-hover hover:text-menu-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-menu-text [&_svg]:size-[calc(var(--dcf-control-height)*7/18)]!",
  optionActive: "inline-flex h-(--dcf-control-height) shrink-0 cursor-pointer items-center justify-center rounded-lg w-(--dcf-control-height) bg-menu-active text-menu-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-menu-text [&_svg]:size-[calc(var(--dcf-control-height)*7/18)]!",
  optionCollapsed: "inline-flex h-(--dcf-control-height) shrink-0 cursor-pointer items-center justify-center rounded-lg w-(--dcf-control-height) text-menu-muted hover:bg-menu-hover hover:text-menu-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-menu-text [&_svg]:size-[calc(var(--dcf-control-height)*4/9)]!",
  optionActiveCollapsed: "inline-flex h-(--dcf-control-height) shrink-0 cursor-pointer items-center justify-center rounded-lg w-(--dcf-control-height) bg-menu-active text-menu-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-menu-text [&_svg]:size-[calc(var(--dcf-control-height)*4/9)]!",
} as const;

/**
 * @description Tailwind class slots of the shell menu footer tools.
 * @property {string} bar - Expanded tools column inside the menu footer, inset as the library insets its items.
 * @property {string} barCollapsed - Collapsed rail tools column.
 * @property {string} language - Language toggle wrapper when expanded.
 * @property {string} languageCollapsed - Language toggle wrapper in the collapsed rail.
 * @property {string} action - Expanded settings and logout rows.
 * @property {string} actionCollapsed - Collapsed settings and logout buttons.
 * @interface IShellMenuFooterTheme
 * @memberOf module:app/components/shell-menu-footer/theme
 * @property {string} actionHost - Host of an expanded action: its wrapper and button fill the row. Never in the rail,
 * where it would shrink the square to its glyph.
 * @property {string} logoutLine - Line of Log out and the plugin actions.
 * @property {string} logoutLineCollapsed - The same in the rail: the actions above Log out, one under the other.
 * @property {string} logoutHost - Host of the expanded Log out: it takes the space the actions leave.
 * @property {string} iconActionActive - Square of an active plugin action.
 * @property {string} icon - Glyph of an expanded action.
 * @property {string} iconCollapsed - Glyph of an action in the rail.
 */
export interface IShellMenuFooterTheme {
  readonly bar: string;
  readonly barCollapsed: string;
  readonly language: string;
  readonly languageCollapsed: string;
  readonly action: string;
  readonly actionCollapsed: string;
  readonly actionHost: string;
  readonly logoutLine: string;
  readonly logoutLineCollapsed: string;
  readonly logoutHost: string;
  readonly iconActionActive: string;
  readonly icon: string;
  readonly iconCollapsed: string;
}

/**
 * @description Theme of the shell menu footer tools.
 * @const shellMenuFooterTheme
 * @type {IShellMenuFooterTheme}
 * @memberOf module:app/components/shell-menu-footer/theme
 */
export const shellMenuFooterTheme = {
  bar: "flex flex-col gap-0.5 px-2 text-sm text-menu-muted",
  barCollapsed: "flex flex-col items-center gap-1 text-sm text-menu-muted",
  language: "w-full [&_ngx-decaf-button]:flex [&_ngx-decaf-button]:w-full [&_ngx-decaf-button>div]:w-full",
  languageCollapsed: "flex justify-center",
  action:
    "flex h-(--dcf-control-height) w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-sm font-medium text-menu-muted hover:bg-menu-hover hover:text-menu-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-menu-text",
  actionCollapsed:
    "flex size-(--dcf-control-height) shrink-0 cursor-pointer items-center justify-center rounded-lg text-menu-muted hover:bg-menu-hover hover:text-menu-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-menu-text",
  actionHost: "[&>div]:w-full [&>div>button]:w-full",
  logoutLine: "flex w-full items-center gap-1",
  logoutLineCollapsed: "flex w-full flex-col items-center gap-1",
  logoutHost: "min-w-0 flex-1 [&>div]:w-full [&>div>button]:w-full",
  iconActionActive:
    "flex size-(--dcf-control-height) shrink-0 cursor-pointer items-center justify-center rounded-lg bg-menu-active text-menu-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-menu-text",
  icon: "shrink-0 text-[length:calc(var(--dcf-control-height)*7/18)]",
  iconCollapsed: "shrink-0 text-[length:calc(var(--dcf-control-height)*4/9)]",
} as const satisfies IShellMenuFooterTheme;
