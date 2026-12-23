/**
 * @module harness-chat/ui/components/command-popup-select/theme
 * @description Tailwind class map of the command popup select.
 */
/** Utility classes used by the command popup select. */
export interface IHarnessCommandPopupSelectTheme {
  readonly root: string;
  readonly search: string;
  readonly searchField: string;
  readonly list: string;
  readonly option: string;
  readonly optionActive: string;
  readonly optionBody: string;
  readonly optionLabel: string;
  readonly optionDetail: string;
  readonly check: string;
  readonly empty: string;
}

export const harnessCommandPopupSelectTheme = {
  root: 'flex w-full flex-col overflow-hidden rounded-[var(--dcf-harness-radius)] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  search: 'border-b border-[var(--dcf-harness-color-border)] px-2 py-1.5',
  searchField:
    'w-full border-0! bg-transparent! p-0! shadow-none!',
  list: 'm-0 flex max-h-72 list-none flex-col overflow-y-auto p-1',
  option:
    'flex min-h-6 w-full cursor-pointer items-start gap-2 rounded-sm bg-transparent px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  optionActive:
    'flex min-h-6 w-full cursor-pointer items-start gap-2 rounded-sm bg-[var(--dcf-harness-interactive-active)] px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-hidden focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  optionBody: 'flex min-w-0 flex-1 flex-col gap-0.5',
  optionLabel: 'text-xs font-medium text-[var(--dcf-harness-fg)]',
  optionDetail: 'text-[length:calc(var(--dcf-font-size)*11/14)] leading-snug text-[var(--dcf-harness-fg-muted)]',
  check:
    'mt-0.5 inline-block size-3.5 shrink-0 bg-current text-[var(--dcf-harness-fg)] [mask-image:url(/assets/harness/icons/check.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  empty: 'm-0 px-3 py-2 text-xs text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IHarnessCommandPopupSelectTheme;
