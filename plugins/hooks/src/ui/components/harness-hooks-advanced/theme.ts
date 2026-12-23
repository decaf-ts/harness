/**
 * @module harness-hooks/ui/components/harness-hooks-advanced/theme
 * @description Tailwind class map of the Hooks settings section.
 * @summary Utility-first class slots of the Hooks settings section. Every
 * colour utility uses the library palette with its `dark:` pair; status badges
 * carry a translated label, never colour alone.
 */

import { harnessSettingsRowTheme, type IHarnessSettingsItemTheme } from "@decaf-ts/harness-core/ui";

/** Status keys of a hook source row. */
export type HookSourceBadgeState =
  | "loaded"
  | "untrusted"
  | "missing"
  | "invalid";

/**
 * @description Tailwind class slots rendered by the Hooks settings section
 * @interface IHooksSettingsTheme
 * @category Harness UI
 */
export interface IHooksSettingsTheme {
  /** Root column flow of the whole section. */
  readonly root: string;
  /** Header row holding title and hint. */
  readonly header: string;
  /** Heading column. */
  readonly heading: string;
  /** Section title typography. */
  readonly title: string;
  /** Section hint typography. */
  readonly hint: string;
  /** Sub-section title typography. */
  readonly sectionTitle: string;
  /** Form column rhythm. */
  readonly section: string;
  readonly form: string;
  readonly sources: string;
  /** One label/control/hint column. */
  readonly field: string;
  /** Field label typography. */
  readonly label: string;
  /** Text-like control surface, size and focus ring. */
  readonly input: string;
  /** Control classes while the field carries a shown validation error. */
  readonly inputInvalid: string;
  /** Extra textarea classes. */
  readonly textarea: string;
  /** Field hint typography. */
  readonly fieldHint: string;
  /** Inline field error typography. */
  readonly fieldError: string;
  /** Error banner surface and text. */
  readonly error: string;
  /** Success banner surface and text. */
  readonly success: string;
  /** Inline notice surface and text. */
  readonly notice: string;
  /** Action row. */
  readonly actions: string;
  /** Neutral action button. */
  readonly button: string;
  /** Primary action button. */
  readonly buttonPrimary: string;
  /** Destructive action button. */
  readonly buttonDanger: string;
  /** Extra classes of a disabled in-flight action. */
  readonly buttonDisabled: string;
  /** Enabled switch label row. */
  readonly toggle: string;
  /** Source row list reset. */
  readonly list: string;

  /** Theme of the settings item that is one row: a path in monospace. */
  readonly rowItem: Partial<IHarnessSettingsItemTheme>;
  /** Lines under the path of a source row. */
  readonly rowText: string;
  /** Icon button of a row. */
  readonly iconButton: string;
  readonly commandList: string;
  /** Badge group row. */
  readonly badges: string;
  /** Complete badge classes per status. */
  readonly statusBadge: Readonly<Record<HookSourceBadgeState, string>>;
  /** Neutral scope/dialect badge classes. */
  readonly badge: string;
  /** Row metadata typography. */
  readonly rowMeta: string;
  /** Row action group. */
  readonly rowActions: string;
  /** Read-only command list surface. */
  readonly commands: string;
  /** One command line typography. */
  readonly command: string;
  /** Add-source inline form surface. */
  readonly addForm: string;
}

/**
 * @description Theme of the advanced hook settings
 * @const hooksSettingsTheme
 * @type {IHooksSettingsTheme}
 */
export const hooksSettingsTheme = {
  root: "dcf-harness-hooks-advanced flex flex-col gap-3",
  header: "flex flex-wrap items-start justify-between gap-2",
  heading: "flex flex-col gap-1",
  title: "m-0 text-[length:calc(var(--dcf-font-size)*15.2/14)] font-semibold text-gray-900 dark:text-white",
  hint: "m-0 text-xs text-gray-500 dark:text-gray-400",
  sectionTitle:
    "m-0 text-[length:calc(var(--dcf-font-size)*14.4/14)] font-semibold text-gray-900 dark:text-white",
  section: "flex flex-col gap-3 px-6",
  form: "flex flex-col",
  sources: "flex flex-col gap-3 pt-3",
  field: "flex flex-col gap-1",
  label: "text-xs font-semibold text-gray-900 dark:text-white",
  input:
    "min-h-9 w-full rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300",
  inputInvalid:
    "min-h-9 w-full rounded-md border border-error-500 bg-white px-2 text-sm text-gray-900 focus:border-error-500 focus:ring-3 focus:ring-error-500/20 focus:outline-hidden dark:border-error-400 dark:bg-gray-900 dark:text-white dark:focus:border-error-300",
  textarea: "resize-y py-1",
  fieldHint: "m-0 text-xs text-gray-500 dark:text-gray-400",
  fieldError: "m-0 text-xs text-error-600 dark:text-error-400",
  error:
    "m-0 flex flex-wrap items-center justify-between gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  success:
    "m-0 rounded-md bg-success-50 px-3 py-2 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-success-700 dark:bg-success-500/10 dark:text-success-400",
  notice:
    "m-0 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-white/[0.04] dark:text-gray-300",
  actions: "inline-flex flex-wrap items-center gap-2",
  button:
    "min-h-8 cursor-pointer rounded-lg border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400",
  buttonPrimary:
    "min-h-8 cursor-pointer rounded-lg border border-primary-500 bg-primary-500 px-3 text-sm font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-primary-400 dark:bg-primary-500 dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400",
  buttonDanger:
    "min-h-8 cursor-pointer rounded-lg border border-gray-200 bg-white px-3 text-sm font-semibold text-error-600 hover:bg-error-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-error-400 dark:hover:bg-error-500/10 dark:focus-visible:outline-primary-400",
  buttonDisabled: "cursor-progress opacity-70",
  toggle: "inline-flex items-center gap-2 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-900 dark:text-white",
  list: "border-y border-[var(--dcf-harness-color-border)]",
  rowItem: {
    ...harnessSettingsRowTheme,
    label: "font-mono text-xs break-words [overflow-wrap:anywhere] text-[var(--dcf-harness-fg)]",
  },
  rowText: "flex min-w-0 flex-col gap-1",
  iconButton:
    "inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06]",
  commandList: "m-0 flex list-none flex-col gap-2 p-0",
  badges: "inline-flex flex-wrap gap-1",
  statusBadge: {
    loaded:
      "rounded-full border border-success-300 bg-success-50 px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-success-700 dark:border-success-500/40 dark:bg-success-500/10 dark:text-success-400",
    untrusted:
      "rounded-full border border-warning-300 bg-warning-50 px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-warning-700 dark:border-warning-500/40 dark:bg-warning-500/10 dark:text-warning-400",
    missing:
      "rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-gray-600 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300",
    invalid:
      "rounded-full border border-error-300 bg-error-50 px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-error-700 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-400",
  },
  badge:
    "rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-gray-700 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300",
  rowMeta: "m-0 text-xs text-gray-500 dark:text-gray-400",
  rowActions: "flex flex-wrap items-center gap-2",
  commands:
    "m-0 flex list-none flex-col gap-1 rounded-md border border-gray-200 bg-gray-50 p-2 dark:border-gray-700 dark:bg-white/[0.04]",
  command: "whitespace-pre-wrap font-mono text-xs break-words text-gray-800 dark:text-gray-200",
  addForm:
    "flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-white/[0.03]",
} as const satisfies IHooksSettingsTheme;
