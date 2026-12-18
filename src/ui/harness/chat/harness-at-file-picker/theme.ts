/**
 * @module harness-ui/chat/harness-at-file-picker/theme
 * @description Tailwind class slots of the harness `@` file picker.
 * @summary Holds the class strings rendered by {@link HarnessAtFilePickerComponent}. Every slot is a
 * plain Tailwind class string with its `dark:` counterpart in the same string, and every colour
 * comes from the library palette.
 */
import type { HarnessAtFileCandidate } from './harness-at-file-picker.component';

/**
 * @description Tailwind class slots rendered by the `@` file picker.
 * @summary Colors come from the palette (`gray-*`, `white`, `primary-*`, `error-*`); there is no
 * off-palette hex. `row` and `rowActive` are complete alternatives so no hover utility competes
 * with the active wash.
 * @property {string} root - Panel surface, border, rounding, elevation, max height and transform origin.
 * @property {string} header - Header row holding the small `at-file` label.
 * @property {string} title - Small muted header label.
 * @property {string} list - Scrollable listbox reset.
 * @property {string} row - Default candidate row surface and hover.
 * @property {string} rowActive - Active candidate row, a complete alternative to `row`.
 * @property {string} icon - Leading folder/file icon tone.
 * @property {string} name - Candidate name text.
 * @property {string} status - Loading line.
 * @property {string} error - Error line.
 * @property {string} empty - Empty-state line.
 * @property {string} truncated - Truncated-index note.
 * @property {string} panelEnter - Enter animation class of the panel (fade plus rise from the composer).
 * @property {string} panelLeave - Leave animation class of the panel (fade out).
 * @property {string} stateEnter - Enter animation class of the loading, empty and error states.
 * @interface IHarnessAtFilePickerTheme
 * @memberOf module:harness-ui/chat/harness-at-file-picker/theme
 */
export interface IHarnessAtFilePickerTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly list: string;
  readonly row: string;
  readonly rowActive: string;
  readonly icon: string;
  readonly name: string;
  readonly status: string;
  readonly error: string;
  readonly empty: string;
  readonly truncated: string;
  readonly panelEnter: string;
  readonly panelLeave: string;
  readonly stateEnter: string;
}

/**
 * @description Theme of the `@` file picker.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces every
 * slot of {@link IHarnessAtFilePickerTheme}.
 * @const harnessAtFilePickerTheme
 * @type {IHarnessAtFilePickerTheme}
 * @memberOf module:harness-ui/chat/harness-at-file-picker/theme
 */
export const harnessAtFilePickerTheme = {
  root: 'origin-bottom flex max-h-64 w-full flex-col overflow-hidden rounded-[10px] border border-gray-200 bg-white text-gray-900 shadow-lg dark:border-gray-700 dark:bg-white/[0.03] dark:text-white',
  header: 'flex items-center gap-2 border-b border-gray-200 px-3 py-1.5 dark:border-gray-700',
  title: 'text-[11px] font-[650] tracking-[0.02em] text-gray-500 dark:text-gray-400',
  list: 'm-0 flex list-none flex-col overflow-y-auto p-1',
  row: 'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[0.82rem] text-gray-900 transition-[background-color,transform] duration-100 ease-out hover:bg-primary-50 dark:text-white dark:hover:bg-primary-500/[0.12]',
  rowActive:
    'flex cursor-pointer items-center gap-2 rounded-md bg-primary-50 px-2 py-1.5 text-[0.82rem] text-gray-900 transition-[background-color,transform] duration-100 ease-out hover:bg-primary-50 dark:bg-primary-500/[0.12] dark:text-white dark:hover:bg-primary-500/[0.12]',
  icon: 'shrink-0 text-gray-500 dark:text-gray-400',
  name: 'min-w-0 truncate',
  status: 'm-0 px-3 py-2 text-[0.72rem] text-gray-500 dark:text-gray-400',
  error: 'm-0 px-3 py-2 text-[0.72rem] text-error-600 dark:text-error-400',
  empty: 'm-0 px-3 py-2 text-[0.72rem] text-gray-500 dark:text-gray-400',
  truncated:
    'm-0 border-t border-gray-200 px-3 py-1.5 text-[0.72rem] text-gray-500 dark:border-gray-700 dark:text-gray-400',
  panelEnter: 'animate-[dcfh-fade-rise_150ms_ease-out_both]',
  panelLeave: 'animate-[dcfh-fade-out_100ms_ease-out_both]',
  stateEnter: 'animate-[dcfh-fade-in_120ms_ease-out_both]',
} as const satisfies IHarnessAtFilePickerTheme;

/** One picker row projected from a ranked workspace entry. */
export type { HarnessAtFileCandidate };
