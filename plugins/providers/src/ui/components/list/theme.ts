/**
 * @module harness-providers/ui/components/list/theme
 * @description Theme of the providers list.
 */

/**
 * @description Class slots of the providers list
 * @interface IHarnessProvidersListTheme
 * @property {string} root - the column.
 * @property {string} tabs - the tab list.
 * @property {string} tab - one provider.
 * @property {string} selected - added to the selected one.
 * @property {string} name - its name.
 * @property {Readonly<Record<string, string>>} dot - the status dot, by status.
 * @property {string} error - a load failure.
 */
export interface IHarnessProvidersListTheme {
  readonly root: string;
  readonly tabs: string;
  readonly tab: string;
  readonly selected: string;
  readonly name: string;
  readonly dot: Readonly<Record<"ready" | "missing" | "off", string>>;
  readonly error: string;
}

export const harnessProvidersListTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  tabs: "flex flex-col gap-1",
  tab: "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-left hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-logo)]",
  selected: "border-[var(--dcf-harness-color-border)]! bg-[var(--dcf-harness-interactive-hover)]!",
  name: "min-w-0 truncate",
  dot: {
    ready: "size-2 shrink-0 rounded-full bg-success-700 dark:bg-success-500",
    missing: "size-2 shrink-0 rounded-full bg-warning-600 dark:bg-warning-500",
    off: "size-2 shrink-0 rounded-full bg-gray-500 dark:bg-gray-400",
  },
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessProvidersListTheme;
