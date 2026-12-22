/**
 * @module harness-webhook/ui/components/harness-webhook-settings/theme
 * @description Theme slot map of the Webhooks settings section.
 * @summary Tailwind utility classes only, each colour paired with its `dark:`
 * variant.
 */

/**
 * @description Theme slots of the Webhooks settings section
 * @interface IWebhookSettingsTheme
 * @category Harness UI
 */
export interface IWebhookSettingsTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly hint: string;
  readonly form: string;
  readonly field: string;
  readonly label: string;
  readonly input: string;
  readonly inputInvalid: string;
  readonly fieldHint: string;
  readonly fieldError: string;
  readonly error: string;
  readonly success: string;
  readonly notice: string;
  readonly actions: string;
  readonly button: string;
  readonly buttonPrimary: string;
  readonly buttonDisabled: string;
  readonly toggle: string;
  readonly sectionTitle: string;
  readonly rulesList: string;
  readonly rulesRow: string;
  readonly ruleId: string;
  readonly empty: string;
}

/**
 * @description Tailwind class map of the Webhooks settings section
 * @const webhookSettingsTheme
 * @type {IWebhookSettingsTheme}
 * @category Harness UI
 */
export const webhookSettingsTheme = {
  root: "flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-white/[0.03]",
  header: "flex flex-wrap items-start justify-between gap-3",
  heading: "flex flex-col gap-1",
  title: "m-0 text-base font-semibold text-gray-900 dark:text-white",
  hint: "m-0 text-[0.8125rem] text-gray-600 dark:text-gray-300",
  form: "flex flex-col gap-4",
  field: "flex flex-col gap-1.5",
  label: "text-[0.8125rem] font-medium text-gray-900 dark:text-white",
  input:
    "min-h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:placeholder:text-gray-500 dark:focus-visible:outline-primary-400",
  inputInvalid:
    "min-h-9 w-full rounded-lg border border-error-500 bg-white px-3 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-error-500 dark:border-error-500 dark:bg-white/[0.03] dark:text-white dark:focus-visible:outline-error-400",
  fieldHint: "m-0 text-xs text-gray-500 dark:text-gray-400",
  fieldError: "m-0 text-xs text-error-600 dark:text-error-400",
  error:
    "m-0 flex flex-wrap items-center justify-between gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  success:
    "m-0 rounded-md bg-success-50 px-3 py-2 text-[0.78rem] text-success-700 dark:bg-success-500/10 dark:text-success-400",
  notice:
    "m-0 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-white/[0.04] dark:text-gray-300",
  actions: "inline-flex flex-wrap items-center gap-2",
  button:
    "min-h-8 cursor-pointer rounded-lg border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400",
  buttonPrimary:
    "min-h-8 cursor-pointer rounded-lg border border-primary-500 bg-primary-500 px-3 text-sm font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-primary-400 dark:bg-primary-500 dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400",
  buttonDisabled: "cursor-progress opacity-70",
  toggle:
    "inline-flex items-center gap-2 text-[0.8125rem] text-gray-900 dark:text-white",
  sectionTitle: "m-0 text-sm font-semibold text-gray-900 dark:text-white",
  rulesList: "m-0 flex list-none flex-col gap-1 p-0",
  rulesRow:
    "rounded-md border border-gray-200 bg-gray-50 px-2 py-1 dark:border-gray-700 dark:bg-white/[0.04]",
  ruleId:
    "font-mono text-xs break-words text-gray-800 dark:text-gray-200",
  empty:
    "m-0 rounded-lg border border-dashed border-gray-300 p-3 text-[0.8125rem] text-gray-600 dark:border-gray-600 dark:text-gray-300",
} as const satisfies IWebhookSettingsTheme;
