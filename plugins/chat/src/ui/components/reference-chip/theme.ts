/**
 * @module harness-chat/ui/components/reference-chip/theme
 * @description Tailwind class map of the composer reference chip.
 */

/** Utility classes used by the composer reference chip. */
export interface IHarnessComposerReferenceChipTheme {
  readonly root: string;
  readonly pill: string;
  readonly chip: string;
  readonly label: string;
  readonly pillRemove: string;
  readonly drop: string;
  readonly list: string;
  readonly row: string;
  readonly index: string;
  readonly name: string;
  readonly rowRemove: string;
  readonly code: string;
  readonly page: string;
}

const focus =
  'outline-hidden focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]';
const button = `inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] ${focus}`;
const detail = 'col-start-2 truncate font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]';

/**
 * @description Class map of the composer reference chip.
 * @const harnessComposerReferenceChipTheme
 * @type {IHarnessComposerReferenceChipTheme}
 */
export const harnessComposerReferenceChipTheme = {
  root: 'relative inline-flex max-w-full self-start',
  pill: 'inline-flex min-h-7 min-w-0 max-w-full items-center gap-0 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] pr-1 text-xs text-[var(--dcf-harness-fg)]',
  chip: `inline-flex min-h-6 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent py-0.5 pl-2.5 pr-0 text-xs text-[var(--dcf-harness-fg)] ${focus}`,
  label: 'min-w-0 truncate',
  pillRemove:
    'inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-[var(--dcf-harness-fg-muted)] outline-none hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  drop: 'absolute bottom-full left-0 z-[5] w-max min-w-40 max-w-[min(360px,80vw)] pb-2',
  list: 'm-0 max-h-[300px] list-none overflow-y-auto rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-1 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*17.6/14)] text-[var(--dcf-harness-fg)] shadow-lg',
  row: 'grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 rounded-lg py-2 pl-2.5 pr-1.5 hover:bg-[var(--dcf-harness-interactive-hover)]',
  index: 'font-medium text-[var(--dcf-harness-fg-muted)]',
  name: 'truncate font-medium',
  rowRemove: `col-start-3 row-start-1 -mt-1 self-start ${button}`,
  code: detail,
  page: detail,
} as const satisfies IHarnessComposerReferenceChipTheme;
