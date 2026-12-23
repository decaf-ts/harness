/**
 * @module harness-commands/ui/components/list/theme
 * @description Tailwind class map of the custom commands.
 */

/** Class slots of the custom commands. */
export interface IHarnessCommandsListTheme {
  readonly root: string;
  /** What the card shows in place of the rows: loading, failure or nothing yet. */
  readonly section: string;
  readonly toolbar: string;
  readonly scope: string;
  readonly tab: string;
  readonly count: string;
  readonly search: string;
  readonly headingRow: string;
  readonly heading: string;
  readonly actions: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly buttonDanger: string;
  readonly iconButton: string;
  readonly state: string;
  readonly error: string;
  readonly list: string;
  readonly row: string;
  readonly rowDimmed: string;
  readonly rowMain: string;
  readonly rowTitle: string;
  readonly rowText: string;
  readonly rowHint: string;
  readonly rowError: string;
  readonly rowControls: string;
  readonly muted: string;
  readonly toggle: string;
  /** Row switch: its label is for assistive technology only. */
  readonly rowToggle: string;
  readonly form: string;
  readonly field: string;
  readonly label: string;
  readonly value: string;
  readonly input: string;
  readonly textarea: string;
  readonly footer: string;
  readonly dialog: string;
  readonly target: string;
  readonly selectAll: string;
  readonly group: string;
  readonly groupToggle: string;
  readonly groupTitle: string;
  readonly groupBody: string;
  readonly candidate: string;
  readonly candidateSkipped: string;
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400";
const button = `min-h-8 cursor-pointer rounded-lg border px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const neutral =
  "border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06]";
const input = `min-h-9 w-full rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-900 dark:text-white ${focus}`;
const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the custom commands. */
export const harnessCommandsListTheme = {
  root: "dcf-harness-commands-list flex flex-col gap-3 text-gray-900 dark:text-white",
  section: "flex flex-col gap-3 px-6 py-4",
  toolbar: "flex flex-wrap items-center gap-3",
  scope: "w-44 shrink-0",
  tab: "text-sm font-medium whitespace-nowrap",
  count: "ml-1 text-xs font-normal text-gray-500 dark:text-gray-400",
  search: "order-last w-full sm:order-none sm:ml-auto sm:w-72 sm:shrink-0",
  headingRow: "flex flex-wrap items-center gap-3",
  heading: "m-0 text-sm font-medium text-[var(--dcf-harness-fg-muted)]",
  actions: "ml-auto flex items-center gap-2",
  button: `${button} ${neutral}`,
  buttonPrimary: `${button} border-primary-500 bg-primary-500 text-white hover:bg-primary-600 dark:border-primary-400`,
  buttonDanger: `${button} ${neutral} !text-error-600 dark:!text-error-400`,
  iconButton: `${button} ${neutral} inline-flex size-8 items-center justify-center px-0`,
  state: "m-0 py-2 text-sm text-gray-600 dark:text-gray-300",
  error:
    "m-0 flex flex-wrap items-center gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  list: "m-0 flex list-none flex-col divide-y divide-[var(--dcf-harness-color-border)] p-0",
  row: "flex flex-wrap items-center gap-3 px-6 py-3",
  rowDimmed: "[&>div:first-child]:opacity-60",
  rowMain: "flex min-w-0 flex-1 basis-48 flex-col gap-0.5",
  rowTitle: "m-0 text-sm font-medium break-words",
  rowText: `m-0 line-clamp-2 break-words ${muted}`,
  rowHint: `m-0 truncate font-mono ${muted}`,
  rowError: "m-0 text-xs text-error-600 dark:text-error-400",
  rowControls: "ml-auto flex shrink-0 flex-wrap items-center gap-2",
  muted,
  toggle: "inline-flex items-center gap-2 text-xs",
  rowToggle: "inline-flex items-center [&>span]:sr-only",
  form: "flex flex-col gap-3 text-gray-900 dark:text-white",
  field: "flex flex-col gap-1",
  label: "text-[0.8125rem] font-medium",
  value: "text-sm",
  input,
  textarea: "min-h-44 resize-y py-1 font-mono",
  footer: "flex w-full flex-wrap items-center gap-2 text-gray-900 dark:text-white",
  dialog: "flex flex-col gap-3 text-gray-900 dark:text-white",
  target: "flex flex-wrap items-center justify-end gap-2",
  selectAll:
    "flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2 text-sm dark:border-gray-700",
  group:
    "flex flex-col border-b border-gray-200 pb-2 last:border-b-0 dark:border-gray-700",
  groupToggle: `flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent py-1 text-left text-gray-900 dark:text-white ${focus}`,
  groupTitle: "text-sm font-semibold",
  groupBody:
    "ml-2 flex flex-col divide-y divide-gray-200 border-l border-gray-200 pl-3 dark:divide-gray-700 dark:border-gray-700",
  candidate: "flex items-start gap-3 py-2",
  candidateSkipped: "opacity-60",
} as const satisfies IHarnessCommandsListTheme;
