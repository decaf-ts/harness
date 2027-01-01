/**
 * @module harness-prompt-studio/ui/components/version-history/theme
 * @description Theme of the version history dialog.
 */

/**
 * @description Class slots of the version history dialog
 * @interface IHarnessPromptStudioVersionHistoryTheme
 * @property {string} root - the dialog content column.
 * @property {string} note - muted note (empty or loading).
 * @property {string} error - refusal or load error line.
 * @property {string} version - one version block.
 * @property {string} versionHeader - version heading row.
 * @property {string} versionTitle - version heading.
 * @property {string} current - the "current" badge of the head version.
 * @property {string} body - the version text.
 * @property {string} diff - the difference against the previous version.
 */
export interface IHarnessPromptStudioVersionHistoryTheme {
  readonly root: string;
  readonly note: string;
  readonly error: string;
  readonly version: string;
  readonly versionHeader: string;
  readonly versionTitle: string;
  readonly current: string;
  readonly body: string;
  readonly diff: string;
}

/**
 * @description Theme of the version history dialog
 * @const harnessPromptStudioVersionHistoryTheme
 * @type {IHarnessPromptStudioVersionHistoryTheme}
 */
export const harnessPromptStudioVersionHistoryTheme = {
  root: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
  version: "flex min-w-0 flex-col gap-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-2",
  versionHeader: "flex min-w-0 flex-wrap items-center justify-between gap-2",
  versionTitle: "m-0 text-xs font-semibold text-[var(--dcf-harness-fg)]",
  current:
    "inline-flex items-center rounded-sm border border-[var(--dcf-harness-color-brand-primary)] bg-[var(--dcf-harness-accent-weak)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--dcf-harness-fg)]",
  body: "m-0 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-[var(--dcf-harness-bg-2)] p-2 text-xs text-[var(--dcf-harness-fg)]",
  diff: "min-w-0 overflow-auto rounded-md border border-[var(--dcf-harness-color-border)]",
} as const satisfies IHarnessPromptStudioVersionHistoryTheme;
