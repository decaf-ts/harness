/**
 * @module harness-providers/ui/helpers/theme
 * @description Classes shared by the components of the providers screen.
 * @summary Tailwind utilities only, each colour with its `dark:` pair: the
 * surfaces of the other settings sections.
 */
const focus =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400";
const button = `inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const neutral =
  "border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06]";

/** Class slots used by more than one component of the screen. */
export const providersTheme = {
  button: `${button} ${neutral}`,
  buttonPrimary: `${button} border-primary-500 bg-primary-500 text-white hover:bg-primary-600 dark:border-primary-400`,
  buttonDanger: `${button} border-error-600 bg-error-600 text-white hover:bg-error-700 dark:border-error-500`,
  iconButton: `${button} ${neutral} size-9 px-0`,
  actions: "flex flex-wrap items-center gap-2",
  footer: "flex w-full flex-wrap items-center justify-end gap-2",
  heading: "m-0 text-base font-semibold text-gray-900 dark:text-white",
  title: "m-0 text-sm font-semibold break-words text-gray-900 dark:text-white",
  text: "m-0 text-sm break-words text-gray-900 dark:text-white",
  muted: "m-0 text-xs break-words text-gray-600 dark:text-gray-300",
  code: "font-mono text-xs [overflow-wrap:anywhere] text-gray-700 dark:text-gray-300",
  badge:
    "rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-gray-700 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300",
  label: "m-0 text-xs font-medium text-gray-900 dark:text-white",
  input: `min-h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:placeholder:text-gray-400 ${focus}`,
  notice:
    "m-0 rounded-md bg-gray-100 px-3 py-2 text-xs text-gray-700 dark:bg-white/[0.06] dark:text-gray-200",
  success:
    "m-0 rounded-md bg-success-50 px-3 py-2 text-xs text-success-700 dark:bg-success-500/10 dark:text-success-400",
  error:
    "m-0 rounded-md bg-error-50 px-3 py-2 text-xs text-error-700 dark:bg-error-500/10 dark:text-error-400",
} as const;

/** The text of a failed request. */
export function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The value of a library field event, or a bare value, as text. */
export function textOf(event: unknown): string {
  const value =
    event && typeof event === "object" && "value" in event
      ? (event as { value: unknown }).value
      : event;
  return value === null || value === undefined ? "" : String(value);
}
