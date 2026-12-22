/**
 * @module harness-git/ui/components/harness-git-branch/theme
 * @description Tailwind class slots of the branch selector and its panels.
 * @summary The trigger, popover, search, list and row slots come from `chatModelSelectorTheme`
 * (the panel variant of the model selector); only the slots the selector does not have live here.
 */
export interface IHarnessGitBranchTheme {
  readonly root: string;
  readonly check: string;
  readonly dirty: string;
  readonly noticeOk: string;
  readonly noticeError: string;
  readonly actions: string;
  readonly dialogBody: string;
  readonly field: string;
  readonly label: string;
  readonly error: string;
  readonly actionsRow: string;
  readonly graphBody: string;
  readonly graphEmpty: string;
  readonly graphFooter: string;
  readonly managerBody: string;
  readonly managerList: string;
  readonly managerRow: string;
  readonly managerInfo: string;
  readonly managerHeadline: string;
  readonly managerBranch: string;
  readonly managerOid: string;
  readonly managerPath: string;
  readonly managerActions: string;
  readonly managerConfirm: string;
  /** The model selector's panel, wider: the four actions are sentences. */
  readonly popover: string;
  readonly managerLosses: string;
  readonly warning: string;
  readonly footer: string;
}

export const harnessGitBranchTheme = {
  root: 'relative inline-flex min-w-0 flex-col',
  check: 'ml-auto shrink-0 text-[var(--dcf-harness-fg)]',
  dirty: 'px-2 pb-0.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  noticeOk:
    'mx-1 mb-1 rounded-md bg-[var(--dcf-harness-interactive-hover)] px-2 py-1.5 text-xs text-[var(--dcf-harness-color-status-ready)]',
  noticeError:
    'mx-1 mb-1 rounded-md bg-[var(--dcf-harness-interactive-hover)] px-2 py-1.5 text-xs text-[var(--dcf-harness-color-text-danger)]',
  actions: 'flex flex-col',
  dialogBody: 'flex flex-col gap-3',
  field: 'flex flex-col gap-1.5',
  label: 'text-xs font-medium text-[var(--dcf-harness-fg)]',
  error: 'm-0 text-sm text-[var(--dcf-harness-color-text-danger)]',
  actionsRow: 'flex items-center justify-end gap-2',
  graphBody: 'flex min-h-0 flex-col overflow-y-auto',
  graphEmpty: 'p-4 text-center text-sm text-[var(--dcf-harness-fg-muted)]',
  graphFooter: 'flex w-full items-center justify-center',
  managerBody: 'flex flex-col gap-3',
  managerList: 'flex flex-col gap-2',
  managerRow:
    'flex items-start justify-between gap-3 rounded-lg border border-[var(--dcf-harness-color-border)] px-3 py-2',
  managerInfo: 'flex min-w-0 flex-1 flex-col gap-1',
  managerHeadline: 'flex min-w-0 flex-wrap items-center gap-2 text-sm text-[var(--dcf-harness-fg)]',
  managerBranch: 'min-w-0 truncate font-semibold',
  managerOid: 'font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  managerPath: 'truncate text-xs text-[var(--dcf-harness-fg-muted)]',
  managerActions: 'flex shrink-0 flex-wrap items-center justify-end gap-2',
  managerConfirm:
    'mt-1 flex flex-wrap items-center gap-2 rounded-md bg-[var(--dcf-harness-interactive-hover)] px-2 py-1.5 text-xs text-[var(--dcf-harness-fg)]',
  popover:
    'absolute bottom-full left-0 z-40 mb-1 flex w-80 max-w-[90vw] flex-col gap-1 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[13px] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  managerLosses: 'm-0 list-disc pl-4',
  warning: 'm-0 text-sm text-[var(--dcf-harness-fg-muted)]',
  footer: 'flex w-full items-center justify-end gap-2',
} as const satisfies IHarnessGitBranchTheme;
