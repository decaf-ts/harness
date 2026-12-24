/**
 * @module components/root-shell/header/theme
 * @description Theme of the shell header.
 */

/**
 * @description Background variants accepted by the shell header.
 * @summary `transparent` renders no background and no border; `theme` inherits the shell surface
 * with the bottom separator border.
 * @typeDef ShellHeaderBackground
 * @memberOf module:components/root-shell/header/theme
 */
export type ShellHeaderBackground = 'transparent' | 'theme';

/**
 * @description Tailwind class slots of the shell header.
 * @summary Extends `IHeaderTheme` with the three-zone layout (`left`, `main`, `right`), the
 * background variants and the shell toggle buttons. Every slot is a utility string with its
 * `dark:` pair; colors come from the library palette.
 * @property {string} header - Top-bar root element.
 * @property {Readonly<Record<ShellHeaderBackground, string>>} background - Background variant classes.
 * @property {string} row - Row of the three zones, inside the content container.
 * @property {string} left - Left zone holding the menu/back buttons, title and `[left]` content.
 * @property {string} main - Main zone holding the search box and `[main]` content.
 * @property {string} right - Right zone holding the control group and `[right]` content.
 * @property {string} menuToggle - Menu-toggle button classes.
 * @property {string} backButton - Back-navigation button classes.
 * @property {string} title - Truncating page title heading.
 * @property {string} controls - Right-side control group.
 * @property {string} themeToggle - Inherited library slot; the shell renders no theme/language toggles in the header.
 * @property {string} toggle - Icon-only shell toggle button classes.
 * @interface IShellHeaderTheme
 * @extends IHeaderTheme
 * @memberOf module:components/root-shell/header/theme
 */
export interface IShellHeaderTheme {
  readonly header: string;
  readonly background: Readonly<Record<ShellHeaderBackground, string>>;
  readonly menuToggle: string;
  readonly backButton: string;
  readonly title: string;
  readonly controls: string;
  readonly themeToggle: string;
  readonly row: string;
  readonly left: string;
  readonly main: string;
  readonly right: string;
  readonly toggle: string;
}

/**
 * @description Theme of the shell header.
 * @const shellHeaderTheme
 * @type {IShellHeaderTheme}
 * @memberOf module:components/root-shell/header/theme
 */
export const shellHeaderTheme = {
  header:
    'dcf-header sticky top-0 z-40 block w-full min-w-0 py-3',
  background: {
    transparent: 'border-b-0 bg-transparent',
    theme: 'border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)]',
  },
  row: 'flex w-full min-w-0 items-center gap-2 sm:gap-4',
  left: 'flex min-w-0 flex-1 items-center gap-2 sm:gap-3',
  main: 'flex min-w-0 flex-1 items-center gap-2 sm:gap-3',
  right: 'ml-auto flex shrink-0 items-center gap-2 sm:gap-3',
  menuToggle:
    'shrink-0 text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)]',
  backButton:
    'shrink-0 text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)]',
  title: 'min-w-0 truncate text-base font-semibold text-[var(--dcf-harness-fg)]',
  controls: 'flex shrink-0 items-center gap-2 sm:gap-3',
  themeToggle: 'shrink-0',
  toggle:
    'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
} as const satisfies IShellHeaderTheme;
