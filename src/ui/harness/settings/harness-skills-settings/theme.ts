/**
 * @module ui/harness/settings/harness-skills-settings/theme
 * @description Theme slot map of the Skills settings section.
 * @summary Tailwind utility classes only, each colour paired with its `dark:` variant.
 */

/**
 * @description Theme slots of the Skills settings section
 * @interface IHarnessSkillsSettingsTheme
 * @category Harness UI
 */
export interface IHarnessSkillsSettingsTheme {
  readonly root: string;
  readonly headingRow: string;
  readonly heading: string;
  readonly search: string;
  readonly actions: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly iconButton: string;
  readonly list: string;
  readonly row: string;
  readonly rowMain: string;
  readonly rowTitle: string;
  readonly rowText: string;
  readonly rowError: string;
  readonly rowControls: string;
  readonly toggle: string;
  readonly warning: string;
  readonly notice: string;
  readonly error: string;
  readonly preview: string;
  readonly dialog: string;
  readonly selectAll: string;
  readonly muted: string;
  readonly group: string;
  readonly groupHeader: string;
  readonly groupToggle: string;
  readonly groupTitle: string;
  readonly groupDir: string;
  readonly groupBody: string;
  readonly candidate: string;
  readonly candidateMain: string;
  readonly candidateSkipped: string;
  readonly footer: string;
  readonly footerRow: string;
  readonly preferences: string;
  readonly preferencesTitle: string;
  readonly field: string;
  readonly label: string;
  readonly input: string;
  readonly hint: string;
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400";
const button = `min-h-8 cursor-pointer rounded-lg border px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const neutral =
  "border-gray-200 bg-white text-gray-900 hover:bg-gray-50 aria-pressed:border-primary-500 aria-pressed:bg-primary-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06] dark:aria-pressed:border-primary-400 dark:aria-pressed:bg-primary-500/10";
const input = `min-h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:placeholder:text-gray-500 ${focus}`;

/**
 * @description Tailwind class map of the Skills settings section
 * @const harnessSkillsSettingsTheme
 * @type {IHarnessSkillsSettingsTheme}
 * @category Harness UI
 */
export const harnessSkillsSettingsTheme = {
  root: "flex min-w-0 flex-col gap-3 text-gray-900 dark:text-white",
  headingRow:
    "flex flex-wrap items-center gap-3 border-b border-gray-200 pb-3 dark:border-gray-700",
  heading: "m-0 text-base font-semibold",
  search: "order-last w-full sm:order-none sm:ml-auto sm:w-72",
  actions: "ml-auto flex items-center gap-2 sm:ml-0",
  button: `${button} ${neutral}`,
  buttonPrimary: `${button} border-primary-500 bg-primary-500 text-white hover:bg-primary-600 dark:border-primary-400`,
  iconButton: `${button} ${neutral} inline-flex size-8 items-center justify-center px-0`,
  list: "m-0 flex list-none flex-col divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white p-0 dark:divide-gray-700 dark:border-gray-700 dark:bg-white/[0.03]",
  row: "flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap",
  rowMain: "flex min-w-0 flex-1 basis-full flex-col gap-0.5 sm:basis-0",
  rowTitle: "m-0 text-sm font-medium break-words",
  rowText: "m-0 line-clamp-2 text-xs break-words text-gray-500 dark:text-gray-400",
  rowError: "m-0 text-xs text-error-600 dark:text-error-400",
  rowControls: "ml-auto flex shrink-0 items-center gap-2",
  toggle: "inline-flex items-center gap-2 text-xs",
  warning:
    "flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-50 px-3 py-2 text-xs text-warning-700 dark:bg-warning-500/10 dark:text-warning-400",
  notice: "m-0 py-2 text-xs text-gray-600 dark:text-gray-300",
  error:
    "m-0 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  preview:
    "m-0 rounded-lg bg-gray-100 p-3 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere] text-gray-800 dark:bg-gray-900 dark:text-gray-200",
  dialog: "flex flex-col gap-3 text-gray-900 dark:text-white",
  selectAll:
    "flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2 text-sm dark:border-gray-700",
  muted: "text-xs text-gray-500 dark:text-gray-400",
  group: "flex flex-col border-b border-gray-200 pb-2 last:border-b-0 dark:border-gray-700",
  groupHeader: "flex items-center gap-2",
  groupToggle: `flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent py-1 text-left text-gray-900 dark:text-white ${focus}`,
  groupTitle: "shrink-0 text-sm font-semibold",
  groupDir: "min-w-0 flex-1 truncate text-xs text-gray-500 dark:text-gray-400",
  groupBody:
    "ml-2 flex flex-col divide-y divide-gray-200 border-l border-gray-200 pl-3 dark:divide-gray-700 dark:border-gray-700",
  candidate: "flex items-start gap-3 py-2",
  candidateMain: "flex min-w-0 flex-1 flex-col gap-0.5",
  candidateSkipped: "opacity-60",
  footer: "flex w-full flex-col gap-2 text-gray-900 dark:text-white",
  footerRow: "flex flex-wrap items-center gap-2",
  preferences:
    "mt-3 flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-white/[0.03]",
  preferencesTitle: "m-0 text-sm font-semibold",
  field: "flex flex-col gap-1",
  label: "text-[0.8125rem] font-medium text-gray-900 dark:text-white",
  input,
  hint: "m-0 text-xs text-gray-500 dark:text-gray-400",
} as const satisfies IHarnessSkillsSettingsTheme;
