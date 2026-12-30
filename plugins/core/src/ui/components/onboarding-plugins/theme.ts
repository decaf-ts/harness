/**
 * @module harness-core/ui/components/onboarding-plugins/theme
 * @description Tailwind class slots of the plugins step of the onboarding window.
 */

/** Theme of the plugins step. */
export interface IHarnessOnboardingPluginsTheme {
  /** List of groups, one under the other. */
  readonly root: string;
  /** Group of the information-only plugins. */
  readonly informationGroup: string;
  /** Heading of a group. */
  readonly heading: string;
  /** Heading of the optional group, tight to its list. */
  readonly optionalHeading: string;
  /** Grid of the information-only plugins: 4 columns, 2 below 640. */
  readonly informationList: string;
  /** One information-only plugin: check and name. */
  readonly informationItem: string;
  /** Check of an information-only plugin. */
  readonly informationCheck: string;
  /** Name of an information-only plugin. */
  readonly informationName: string;
  /** Grid of the optional plugins: 2 columns, 1 below 640. */
  readonly optionalList: string;
  /** One optional plugin: text and switch, with a line below except in the last row. */
  readonly optionalRow: string;
  /** Name, description and error of an optional plugin. */
  readonly optionalText: string;
  /** Name of an optional plugin. */
  readonly pluginName: string;
  /** Description of an optional plugin. */
  readonly pluginDescription: string;
  /** Error box under the description of a refused plugin. */
  readonly rowError: string;
  /** Text of the error of a refused plugin. */
  readonly rowErrorText: string;
  /** Cell of the switch: spinner while working and the switch. */
  readonly switchCell: string;
  /** Theme override of the library spinner in a row: 16 by 16 and the primary colour in both palettes. */
  readonly rowSpinner: {
    readonly base: string;
    readonly color: Readonly<Record<string, string>>;
  };
}

/** Class map of the plugins step. */
export const harnessOnboardingPluginsTheme = {
  root: "flex flex-col gap-3",
  informationGroup: "flex flex-col gap-2",
  heading: "m-0 text-sm font-medium text-[var(--dcf-harness-fg-muted)]",
  optionalHeading: "m-0 mb-1 text-sm font-medium text-[var(--dcf-harness-fg-muted)]",
  informationList: "m-0 grid list-none grid-cols-2 gap-1.5 p-0 sm:grid-cols-4",
  informationItem:
    "flex min-w-0 items-center gap-1.5 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-interactive-hover)] px-1.5 py-2 text-xs",
  informationCheck: "inline-flex shrink-0 text-[var(--dcf-harness-color-text-success)]",
  informationName: "min-w-0 break-words",
  optionalList: "m-0 grid list-none grid-cols-1 gap-x-6 p-0 sm:grid-cols-2",
  optionalRow:
    "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-[var(--dcf-harness-color-border)] py-2.5 last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0",
  optionalText: "flex min-w-0 flex-col",
  pluginName: "text-sm font-medium",
  pluginDescription: "text-xs text-[var(--dcf-harness-fg-muted)]",
  rowError: "relative mt-1 w-full",
  rowErrorText: "m-0 text-xs font-semibold break-words text-error-600 dark:text-error-400",
  switchCell: "flex items-center gap-2",
  rowSpinner: {
    base: "inline-flex items-center justify-center",
    color: { primary: "text-primary-500 dark:text-primary-300" },
  },
} as const satisfies IHarnessOnboardingPluginsTheme;
