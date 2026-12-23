/**
 * @module harness-git/ui/components/branch/theme
 * @description Tailwind class slots of the branch selector and its panels.
 * @summary The trigger, search, divider, list and row slots look like the panel of the model selector
 * of the chat.
 */
import type { DcfBadgeComponent } from "@decaf-ts/for-angular";

type BadgeTheme = NonNullable<ReturnType<DcfBadgeComponent["theme"]>>;

export interface IHarnessGitBranchTheme {
  readonly root: string;
  readonly check: string;
  readonly dirty: string;
  /** Library badge theme of the uncommitted count: neutral harness tokens instead of the grey scale. */
  readonly dirtyBadge: BadgeTheme;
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
  readonly empty: string;
  readonly divider: string;
  readonly list: string;
  readonly row: string;
  readonly rowName: string;
  readonly searchField: string;
  readonly searchGlyph: string;
  readonly searchWrap: string;
  readonly trigger: string;
  readonly triggerName: string;
}

export const harnessGitBranchTheme = {
  root: 'relative inline-flex min-w-0 flex-col',
  check: 'ml-auto shrink-0 text-[var(--dcf-harness-fg)]',
  dirty: 'flex px-2 py-2',
  dirtyBadge: {
    color: {
      light: { light: 'bg-[var(--dcf-harness-accent-weak)] text-[var(--dcf-harness-fg)]' },
    } as BadgeTheme['color'],
  },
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
    'absolute bottom-full left-0 z-40 mb-1 flex w-80 max-w-[90vw] flex-col gap-1 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  managerLosses: 'm-0 list-disc pl-4',
  warning: 'm-0 text-sm text-[var(--dcf-harness-fg-muted)]',
  footer: 'flex w-full items-center justify-end gap-2',
  empty:
    'p-2 text-center text-xs text-[var(--dcf-harness-fg-muted)]',
  divider:
    'my-1 h-px w-full shrink-0 bg-[var(--dcf-harness-color-border-overlay)]',
  list:
    'flex max-h-64 flex-col overflow-y-auto',
  row:
    'group/row relative flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 text-left text-[length:calc(var(--dcf-font-size)*13/14)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)]',
  rowName:
    'min-w-0 truncate',
  searchField:
    'h-9! w-full! rounded-lg! border-0! bg-[var(--dcf-harness-interactive-hover)]! pl-8! pr-3! text-[length:calc(var(--dcf-font-size)*13/14)]! text-[var(--dcf-harness-fg)]! placeholder:text-[var(--dcf-harness-fg-muted)]! shadow-none! focus:ring-2! focus:ring-[var(--dcf-harness-color-brand-primary)]/20! focus:border-0! focus:outline-hidden! dark:bg-[var(--dcf-harness-interactive-hover)]! dark:text-[var(--dcf-harness-fg)]! dark:placeholder:text-[var(--dcf-harness-fg-muted)]! dark:border-0! dark:focus:ring-[var(--dcf-harness-color-brand-primary)]/20!',
  searchGlyph:
    'pointer-events-none absolute left-2.5 top-1/2 z-10 inline-block size-3.5 -translate-y-1/2 bg-[var(--dcf-harness-fg-muted)] [mask-image:url(/assets/harness/icons/search.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  searchWrap:
    'relative flex w-full items-center',
  trigger:
    'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-lg bg-transparent px-2 text-[length:calc(var(--dcf-font-size)*13/14)] leading-none text-[var(--dcf-harness-fg)] outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  triggerName:
    'min-w-0 max-w-[28ch] truncate whitespace-nowrap text-[var(--dcf-harness-fg)]',
} as const satisfies IHarnessGitBranchTheme;
