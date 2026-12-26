/**
 * @module harness-git/ui/components/pull-request/theme
 * @description Tailwind class slots of the pull-request dialog.
 * @summary Built on the shared modal; the classes follow the dialog of the branch selector and the
 * rows of the session info box.
 */

/** Overrides of the kit checkbox: the keyboard focus outline in the harness focus token. */
export interface IHarnessGitPullRequestCheckboxTheme {
  readonly boxInput: string;
}

/** Class slots of the pull-request dialog. */
export interface IHarnessGitPullRequestTheme {
  readonly body: string;
  readonly field: string;
  readonly label: string;
  readonly hint: string;
  readonly error: string;
  readonly notice: string;
  readonly actionsRow: string;
  readonly blocked: string;
  readonly command: string;
  readonly commandText: string;
  readonly summary: string;
  readonly row: string;
  readonly value: string;
  readonly mono: string;
  readonly commits: string;
  readonly commitRow: string;
  readonly commitHash: string;
  readonly commitSubject: string;
  readonly draftRow: string;
  readonly generateRow: string;
  readonly result: string;
  readonly link: string;
  readonly checkbox: IHarnessGitPullRequestCheckboxTheme;
}

export const harnessGitPullRequestTheme = {
  body: "flex flex-col gap-3",
  field: "flex flex-col gap-1.5",
  label: "shrink-0 text-xs font-medium text-[var(--dcf-harness-fg)]",
  hint: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-sm text-[var(--dcf-harness-color-text-danger)]",
  notice:
    "m-0 rounded-md bg-[var(--dcf-harness-interactive-hover)] px-2 py-1.5 text-sm text-[var(--dcf-harness-fg)]",
  actionsRow: "flex flex-wrap items-center justify-end gap-2",
  blocked: "flex flex-col gap-2",
  command: "flex flex-wrap items-center gap-2",
  commandText:
    "min-w-0 flex-1 rounded-md bg-[var(--dcf-harness-interactive-hover)] px-2 py-1.5 font-mono text-xs break-all text-[var(--dcf-harness-fg)]",
  summary:
    "flex flex-col gap-1 rounded-md border border-[var(--dcf-harness-color-border)] p-3 text-sm text-[var(--dcf-harness-fg)]",
  row: "flex min-w-0 items-baseline justify-between gap-3",
  value: "min-w-0 truncate text-right text-[var(--dcf-harness-fg)]",
  mono: "min-w-0 truncate font-mono text-xs text-[var(--dcf-harness-fg)]",
  commits: "m-0 flex max-h-40 flex-col gap-1 overflow-y-auto p-0",
  commitRow: "flex min-w-0 list-none items-baseline gap-2 text-xs",
  commitHash: "shrink-0 font-mono text-[var(--dcf-harness-fg-muted)]",
  commitSubject: "min-w-0 truncate text-[var(--dcf-harness-fg)]",
  draftRow: "inline-flex min-w-0 items-center",
  generateRow: "flex flex-wrap items-center gap-2",
  result: "flex flex-col gap-2",
  link: "inline-block min-h-6 w-fit cursor-pointer rounded text-[var(--dcf-harness-fg)] underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  checkbox: {
    boxInput:
      "w-[calc(var(--dcf-control-height)*5/9)] h-[calc(var(--dcf-control-height)*5/9)] appearance-none cursor-pointer dark:border-gray-400 border border-gray-500 checked:border-transparent rounded-md disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]",
  },
} as const satisfies IHarnessGitPullRequestTheme;
