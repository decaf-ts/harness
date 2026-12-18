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
    'dcf-header sticky top-0 z-40 flex w-full min-w-0 items-center gap-2 px-3.75 py-3 min-[640px]:px-7.5 min-[992px]:px-10 sm:gap-4',
  background: {
    transparent: 'border-b-0 bg-transparent',
    theme: 'border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-950',
  },
  left: 'flex min-w-0 flex-1 items-center gap-2 sm:gap-3',
  main: 'flex min-w-0 flex-1 items-center gap-2 sm:gap-3',
  right: 'ml-auto flex shrink-0 items-center gap-2 sm:gap-3',
  menuToggle:
    'shrink-0 text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.03] dark:hover:text-gray-300',
  backButton:
    'shrink-0 text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.03] dark:hover:text-gray-300',
  title: 'min-w-0 truncate text-base font-semibold text-gray-900 dark:text-white',
  controls: 'flex shrink-0 items-center gap-2 sm:gap-3',
  themeToggle: 'shrink-0',
  toggle:
    'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white dark:focus-visible:outline-primary-400',
} as const satisfies IShellHeaderTheme;
