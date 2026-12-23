/**
 * @module harness-hooks/ui/components/harness-hooks-settings/theme
 * @description Tailwind class map of the Hooks settings section.
 * @summary Utility classes only, each colour paired with its `dark:` variant;
 * the same surfaces as the Skills settings section.
 */

import { harnessSettingsRowTheme, type IHarnessSettingsItemTheme } from "@decaf-ts/harness-core/ui";

/**
 * @description Class slots of the Hooks settings section
 * @interface IHarnessHooksSettingsTheme
 * @category Harness UI
 */
export interface IHarnessHooksSettingsTheme {
  readonly root: string;
  readonly section: string;
  readonly toolbar: string;
  readonly scope: string;
  readonly count: string;
  readonly search: string;
  readonly headingRow: string;
  readonly heading: string;
  readonly actions: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly buttonDanger: string;
  readonly iconButton: string;
  readonly list: string;
  /** Theme of the settings item that is one row: a command in monospace. */
  readonly rowItem: Partial<IHarnessSettingsItemTheme>;
  readonly rowMain: string;
  readonly rowTitle: string;
  readonly rowControls: string;
  readonly dimmed: string;
  readonly code: string;
  readonly commands: string;
  readonly badge: string;
  readonly switch: string;
  readonly knob: string;
  readonly toggle: string;
  readonly muted: string;
  readonly value: string;
  readonly success: string;
  readonly warning: string;
  readonly warningBlock: string;
  readonly notice: string;
  readonly error: string;
  readonly dialog: string;
  readonly preview: string;
  readonly field: string;
  readonly label: string;
  readonly input: string;
  readonly textarea: string;
  readonly fieldError: string;
  readonly advanced: string;
  readonly disclosure: string;
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400";
const button = `min-h-8 cursor-pointer rounded-lg border px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const neutral =
  "border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06]";
const muted = "m-0 text-xs break-words text-gray-500 dark:text-gray-400";
const warning =
  "rounded-lg bg-warning-50 px-3 py-2 text-xs text-warning-700 dark:bg-warning-500/10 dark:text-warning-400";

/**
 * @description Theme of the Hooks settings section
 * @const harnessHooksSettingsTheme
 * @type {IHarnessHooksSettingsTheme}
 */
export const harnessHooksSettingsTheme = {
  root: "dcf-harness-hooks-settings flex min-w-0 flex-col gap-3 py-6 text-gray-900 dark:text-white",
  section: "flex flex-col gap-3 px-6",
  toolbar: "flex flex-wrap items-center gap-3",
  scope: "w-full sm:w-52",
  count: "text-sm font-medium whitespace-nowrap",
  search: "w-full sm:ml-auto sm:w-72",
  headingRow:
    "flex flex-wrap items-center justify-between gap-3",
  heading: "m-0 text-base font-semibold",
  actions: "flex flex-wrap items-center gap-2",
  button: `${button} ${neutral}`,
  buttonPrimary: `${button} border-primary-500 bg-primary-500 text-white hover:bg-primary-600 dark:border-primary-400`,
  buttonDanger: `${button} border-error-600 bg-error-600 text-white hover:bg-error-700 dark:border-error-500`,
  iconButton: `${button} ${neutral} inline-flex size-8 items-center justify-center px-0`,
  list: "border-t border-[var(--dcf-harness-color-border)]",
  rowItem: {
    ...harnessSettingsRowTheme,
    label: "font-mono text-sm break-words [overflow-wrap:anywhere] text-[var(--dcf-harness-fg)]",
  },
  rowMain: "flex min-w-0 flex-col gap-0.5",
  rowTitle: "m-0 text-sm font-medium break-words",
  rowControls: "flex flex-wrap items-center justify-end gap-2",
  dimmed: "[&>div:first-child]:opacity-55",
  code: "whitespace-pre-wrap font-mono text-xs [overflow-wrap:anywhere]",
  commands: "m-0 flex list-none flex-col gap-1 p-0",
  badge:
    "rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold whitespace-nowrap text-gray-700 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300",
  switch: `group inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-gray-400 bg-gray-300 p-0.5 aria-checked:border-primary-500 aria-checked:bg-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-500 dark:bg-gray-600 dark:aria-checked:border-primary-400 dark:aria-checked:bg-primary-500 ${focus}`,
  knob: "size-4.5 rounded-full bg-white transition-transform group-aria-checked:translate-x-5 motion-reduce:transition-none dark:group-aria-checked:bg-gray-900",
  toggle: "inline-flex items-center gap-2 text-sm",
  muted,
  value: "m-0 text-sm break-words",
  success:
    "m-0 rounded-md bg-success-50 px-3 py-2 text-xs text-success-700 dark:bg-success-500/10 dark:text-success-400",
  warning: `flex flex-wrap items-center justify-between gap-2 ${warning}`,
  warningBlock: `flex flex-col gap-2 ${warning}`,
  notice: "m-0 py-2 text-xs text-gray-600 dark:text-gray-300",
  error:
    "m-0 flex flex-wrap items-center justify-between gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  dialog: "flex flex-col gap-3 text-gray-900 dark:text-white",
  preview:
    "m-0 rounded-lg bg-gray-100 p-3 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere] text-gray-800 dark:bg-gray-900 dark:text-gray-200",
  field: "flex flex-col gap-1",
  label: "m-0 text-[length:calc(var(--dcf-font-size)*13/14)] font-medium text-gray-900 dark:text-white",
  input: `min-h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:placeholder:text-gray-500 ${focus}`,
  textarea: "resize-y py-1 font-mono",
  fieldError: "m-0 text-xs text-error-600 dark:text-error-400",
  advanced: "flex flex-col gap-3 border-t border-[var(--dcf-harness-color-border)] py-3",
  disclosure: `inline-flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-sm font-semibold text-gray-900 dark:text-white ${focus}`,
} as const satisfies IHarnessHooksSettingsTheme;
