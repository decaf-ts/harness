/**
 * @module harness-commands/ui/components/form/theme
 * @description Tailwind class map of the create and edit window of a custom command.
 */

/** Class slots of the create and edit window of a custom command. */
export interface IHarnessCommandsFormTheme {
  readonly form: string;
  readonly field: string;
  readonly label: string;
  readonly value: string;
  readonly error: string;
  readonly footer: string;
}

/** Theme of the create and edit window of a custom command. */
export const harnessCommandsFormTheme = {
  form: "flex flex-col gap-3 text-gray-900 dark:text-white",
  field: "flex flex-col gap-1",
  label: "text-[length:calc(var(--dcf-font-size)*13/14)] font-medium",
  value: "text-sm",
  error:
    "m-0 flex flex-wrap items-center gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  footer: "flex w-full flex-wrap items-center gap-2 text-gray-900 dark:text-white",
} as const satisfies IHarnessCommandsFormTheme;
