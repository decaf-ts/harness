/**
 * @module harness-prompt-studio/ui/components/row/theme
 * @description Theme of one side-menu row of Prompt Studio.
 */

/** One row shown in the Prompt Studio side menu: a prompt or a dataset. */
export interface IPromptStudioSideRow {
  readonly id: string;
  readonly kind: "prompt" | "dataset";
  readonly name: string;
  readonly count: number;
  readonly countKey: "completionsCount" | "itemsCount";
}

/**
 * @description Class slots of a side-menu row
 * @interface IHarnessPromptStudioRowTheme
 * @property {string} root - the row line.
 * @property {string} openHost - the host element of the name button, as a flex item that shrinks.
 * @property {string} open - the name button that opens the row.
 * @property {string} name - the name text.
 * @property {string} moreHost - the host element of the menu button, keeping its width.
 * @property {string} more - the icon-only menu button.
 */
export interface IHarnessPromptStudioRowTheme {
  readonly root: string;
  readonly openHost: string;
  readonly open: string;
  readonly name: string;
  readonly moreHost: string;
  readonly more: string;
}

export const harnessPromptStudioRowTheme = {
  root:
    "flex w-full min-w-0 items-center gap-1 rounded-md px-1 py-1 hover:bg-[var(--dcf-harness-interactive-hover)]",
  openHost: "flex min-w-0 flex-1 [&>div]:flex [&>div]:w-full [&>div]:min-w-0",
  open:
    "flex w-full min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-left text-sm text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  name: "min-w-0 flex-1 truncate",
  moreHost: "flex shrink-0 [&>div]:flex",
  more:
    "flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
} as const satisfies IHarnessPromptStudioRowTheme;
