/**
 * @module harness-providers/cli/ui/components/accordion/theme
 * @description Theme of the collapsible rows of the CLIs.
 */

/**
 * @description Class slots of the rows of the CLIs
 * @interface IHarnessProvidersAccordionTheme
 * @property {string} root - the block.
 * @property {string} item - one CLI: its row and its settings.
 * @property {string} heading - holds the button of the row.
 * @property {string} row - the button that opens and closes.
 * @property {string} mark - the image of a known provider.
 * @property {string} name - the name of the CLI.
 * @property {string} status - its status, dot and text.
 * @property {Readonly<Record<string, string>>} dot - the status dot, by status.
 * @property {string} chevron - the open and closed mark.
 * @property {string} panel - the settings of the open one.
 */
export interface IHarnessProvidersAccordionTheme {
  readonly root: string;
  readonly item: string;
  readonly heading: string;
  readonly row: string;
  readonly mark: string;
  readonly name: string;
  readonly status: string;
  readonly dot: Readonly<Record<"ready" | "missing" | "off", string>>;
  readonly chevron: string;
  readonly panel: string;
}

export const harnessProvidersAccordionTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  // The card does not clip, so the first and last rows round their own hover.
  item: "min-w-0 border-b border-[var(--dcf-harness-color-border)] last:border-b-0 first:[&>h3_button]:rounded-t-lg last:[&>h3_button[aria-expanded=false]]:rounded-b-lg",
  heading: "m-0 flex flex-col text-sm font-medium",
  row: "flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-6 py-4 text-left text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  mark: "size-4 shrink-0",
  name: "min-w-0 flex-1 truncate",
  status: "flex shrink-0 items-center gap-2 text-xs font-normal text-[var(--dcf-harness-fg-muted)]",
  dot: {
    ready: "size-2 shrink-0 rounded-full bg-success-700 dark:bg-success-500",
    missing: "size-2 shrink-0 rounded-full bg-warning-600 dark:bg-warning-500",
    off: "size-2 shrink-0 rounded-full bg-gray-500 dark:bg-gray-400",
  },
  chevron: "shrink-0 transition-transform motion-reduce:transition-none",
  panel: "flex min-w-0 flex-col border-t border-[var(--dcf-harness-color-border)]",
} as const satisfies IHarnessProvidersAccordionTheme;
