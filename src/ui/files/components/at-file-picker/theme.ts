/**
 * @module files/components/at-file-picker/theme
 * @description Theme of the `@path` picker.
 * @summary Holds the class slots rendered by {@link AtFilePickerComponent}; every slot is a plain
 * Tailwind class string with its `dark:` counterparts in the same string, so light and dark never
 * drift apart. The legacy `at-file-picker*` hook classes ride along the slots as stable selectors
 * for existing consumers and specs.
 */

/**
 * @description Tailwind class slots rendered by the `@path` picker.
 * @summary Each slot keeps the hook class the picker rendered before the theme extraction and adds
 * only palette utilities, so the picker follows the dark palette through `dark:` variants.
 * @property {string} root - Host hook class, column layout, panel border, surface, rounding, elevation and max height.
 * @property {string} status - Loading and truncated status lines with the muted small palette.
 * @property {string} list - Scrollable listbox reset: no margin, padding and no list markers.
 * @property {string} row - Candidate row: inline baseline layout, hover wash, pointer cursor and strong text.
 * @property {string} rowActive - Candidate row strings plus the active wash for the keyboard-active row.
 * @property {string} kind - Leading kind marker with the muted palette and fixed width.
 * @property {string} text - Name and path stack that may shrink inside the row.
 * @property {string} name - Strong candidate name.
 * @property {string} detail - Muted, single-line, truncating path description.
 * @property {string} empty - Empty-state line with the muted small palette.
 * @interface IAtFilePickerTheme
 * @memberOf module:files/components/at-file-picker/theme
 */
export interface IAtFilePickerTheme {
  readonly root: string;
  readonly status: string;
  readonly list: string;
  readonly row: string;
  readonly rowActive: string;
  readonly kind: string;
  readonly text: string;
  readonly name: string;
  readonly detail: string;
  readonly empty: string;
}

/**
 * @description Theme of the `@path` picker.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IAtFilePickerTheme} is covered.
 * @const atFilePickerTheme
 * @type {IAtFilePickerTheme}
 * @memberOf module:files/components/at-file-picker/theme
 */
export const atFilePickerTheme = {
  root: 'at-file-picker flex max-h-64 flex-col gap-1 overflow-hidden rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] shadow-lg',
  status:
    'at-file-picker__status m-0 px-[0.6rem] py-[0.35rem] text-[length:calc(var(--dcf-font-size)*11.52/14)] text-[var(--dcf-harness-fg-muted)]',
  list: 'at-file-picker__list m-0 list-none overflow-y-auto p-1',
  row: 'at-file-picker__row flex cursor-pointer items-baseline gap-[0.45rem] rounded-md px-2 py-[0.3rem] text-[length:calc(var(--dcf-font-size)*13.12/14)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)]',
  rowActive:
    'at-file-picker__row at-file-picker__row--active flex cursor-pointer items-baseline gap-[0.45rem] rounded-md bg-[var(--dcf-harness-interactive-active)] px-2 py-[0.3rem] text-[length:calc(var(--dcf-font-size)*13.12/14)] text-[var(--dcf-harness-fg)]',
  kind: 'at-file-picker__kind w-[0.8rem] text-[var(--dcf-harness-fg-muted)]',
  text: 'at-file-picker__text flex min-w-0 flex-col',
  name: 'at-file-picker__name font-semibold',
  detail:
    'at-file-picker__path overflow-hidden text-[length:calc(var(--dcf-font-size)*11.52/14)] text-ellipsis whitespace-nowrap text-[var(--dcf-harness-fg-muted)]',
  empty:
    'at-file-picker__empty m-0 px-[0.6rem] py-[0.35rem] text-[length:calc(var(--dcf-font-size)*11.52/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IAtFilePickerTheme;
