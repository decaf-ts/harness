/**
 * @module harness-ui/projects/harness-workspace-picker/theme
 * @description Tailwind class slots of the harness workspace picker.
 * @summary Holds the class strings rendered by {@link HarnessWorkspacePickerComponent}.
 * Every slot is a plain Tailwind class string; a class that changes between palettes
 * carries its `dark:` counterpart in the same string, and every colour comes from the
 * library palette. There is no off-palette hex and no `color-mix` literal.
 */

/**
 * @description Tailwind class slots rendered by the workspace picker.
 * @summary Colors come from the palette (`gray-*`, `white`, `primary-*`, `warning-*`);
 * the search input and the library select share the library text-field focus pattern,
 * and the muted hint uses the AA-safe pairing. The root keeps the stable non-BEM
 * `dcf-harness-workspace-picker` hook.
 * @property {string} root - Root layout column and its `dcf-` hook class.
 * @property {string} search - Search row wrapper around the label and the input.
 * @property {string} searchLabel - Visually hidden search label (Tailwind `sr-only`).
 * @property {string} input - Search input surface, size and focus ring.
 * @property {string} select - Workspace select surface, size and focus ring.
 * @property {string} hint - Muted status hint (no registered workspaces).
 * @property {string} hintWarn - Warning hint for a stored id that is not registered.
 * @interface IHarnessWorkspacePickerTheme
 * @memberOf module:harness-ui/projects/harness-workspace-picker/theme
 */
export interface IHarnessWorkspacePickerTheme {
  readonly root: string;
  readonly search: string;
  readonly searchLabel: string;
  readonly input: string;
  readonly select: string;
  readonly hint: string;
  readonly hintWarn: string;
}

/** @description Tailwind classes consumed by the workspace picker template. @const harnessWorkspacePickerTheme @type {IHarnessWorkspacePickerTheme} */
export const harnessWorkspacePickerTheme = {
  root: 'dcf-harness-workspace-picker flex min-w-0 flex-col gap-1.5',
  search: 'flex flex-col',
  searchLabel: 'sr-only',
  input:
    'min-h-9 w-full rounded-[0.625rem] border border-gray-300 bg-white px-2 py-1.5 font-[inherit] text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  select:
    'min-h-9 w-full cursor-pointer rounded-[0.625rem] border border-gray-300 bg-white px-2 py-1.5 font-[inherit] text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  hint: 'm-0 text-xs text-gray-500 dark:text-gray-400',
  hintWarn: 'm-0 text-xs text-warning-600 dark:text-warning-400',
} as const satisfies IHarnessWorkspacePickerTheme;
