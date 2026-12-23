import type { FilesExtraId, FilesExtraState } from "../../../shared/extras";

/**
 * @module harness-files/ui/components/extras/theme
 * @description Tailwind class map of the extras list of the Files settings.
 * @summary Every slot is a plain Tailwind class string with its `dark:` pair in the
 * same string, reading the harness tokens for surfaces and text.
 */

/**
 * @description Class slots of the extras list.
 * @interface IDcfHarnessFilesExtrasTheme
 * @property {string} root - list column
 * @property {string} description - short explanation over the list
 * @property {string} list - rows of the extras
 * @property {string} meta - size, host and licence line, under the description
 * @property {string} side - right column: state, button, progress and failures
 * @property {string} state - state text
 * @property {string} actions - action buttons of a row
 * @property {string} primary - install button
 * @property {string} secondary - cancel and remove buttons
 * @property {string} progress - progress bar and its label
 * @property {string} failure - failure message
 * @property {string} notice - message shown while the plugin is off
 * @property {string} srOnly - screen-reader-only text
 * @memberOf module:harness-files/ui/components/extras/theme
 */
export interface IDcfHarnessFilesExtrasTheme {
  readonly root: string;
  readonly section: string;
  readonly description: string;
  readonly list: string;
  readonly meta: string;
  readonly side: string;
  readonly state: string;
  readonly actions: string;
  readonly primary: string;
  readonly secondary: string;
  readonly progress: string;
  readonly failure: string;
  readonly notice: string;
  readonly srOnly: string;
}

/** One row of the extras list as the template draws it. */
export interface IFilesExtraRow {
  readonly id: FilesExtraId;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly bytes: number;
  readonly host: string;
  readonly licence: string;
  readonly state: FilesExtraState | "failed";
  readonly installing: boolean;
  readonly progress?: number;
  readonly step?: string;
  readonly failureKey?: string;
}

/**
 * @description Theme class map of the extras list.
 * @const dcfHarnessFilesExtrasTheme
 * @type {IDcfHarnessFilesExtrasTheme}
 * @memberOf module:harness-files/ui/components/extras/theme
 */
export const dcfHarnessFilesExtrasTheme = {
  root: "flex flex-col gap-3 pt-4 text-[var(--dcf-harness-fg)]",
  section: "flex flex-col gap-3 px-6 last:pb-4",
  description: "text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-gray-600 dark:text-gray-300",
  list: "border-t border-[var(--dcf-harness-color-border)]",
  meta: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  side: "flex min-w-0 flex-col items-end gap-2 text-right sm:max-w-64",
  state: "text-xs text-gray-600 dark:text-gray-300",
  actions: "flex flex-wrap gap-2",
  primary:
    "inline-flex cursor-pointer items-center rounded-md border-0 bg-primary-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-primary-700 disabled:cursor-default disabled:opacity-50 dark:bg-primary-500 dark:hover:bg-primary-400",
  secondary:
    "inline-flex cursor-pointer items-center rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent px-2.5 py-1 text-xs font-medium text-gray-900 hover:bg-[var(--dcf-harness-interactive-hover)] disabled:cursor-default disabled:opacity-50 dark:text-gray-100",
  progress: "flex w-full items-center gap-2 sm:w-40",
  failure: "text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-error-600 dark:text-error-400",
  notice:
    "rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] p-3 text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-gray-600 dark:text-gray-300",
  srOnly: "sr-only",
} as const satisfies IDcfHarnessFilesExtrasTheme;
