/**
 * @module harness-workspaces/ui/components/harness-workspace-approval-selector/theme
 * @description Tailwind class map of the composer approval-mode selector.
 */
export interface IHarnessWorkspaceApprovalSelectorTheme {
  readonly root: string;
  readonly trigger: string;
  readonly triggerTooltip: string;
  readonly triggerIconDanger: string;
  readonly triggerLabel: string;
  readonly triggerChevron: string;
  readonly panel: string;
  readonly item: string;
  readonly itemActive: string;
  readonly itemIcon: string;
  readonly itemIconDanger: string;
  readonly itemBody: string;
  readonly itemTitle: string;
  readonly itemTitleDanger: string;
  readonly itemDescription: string;
  readonly itemDescriptionDanger: string;
  readonly itemCheck: string;
  readonly note: string;
  readonly glyphHand: string;
  readonly glyphPencilLine: string;
  readonly glyphShieldCheck: string;
  readonly glyphShieldAlert: string;
  readonly glyphCheck: string;
  readonly glyphChevron: string;
}

const GLYPH_BASE =
  'inline-block shrink-0 bg-current [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]';

export const harnessWorkspaceApprovalSelectorTheme = {
  root: 'relative inline-flex flex-col',
  // Icon-only when the composer is 468px wide or less (`@max-[469px]` is an exclusive bound).
  trigger:
    'group/approval min-w-0 gap-1.5! px-2.5! text-[length:calc(var(--dcf-font-size)*13/14)]! font-normal! leading-none! normal-case! h-7! @max-[469px]:w-7! @max-[469px]:px-0!',
  triggerTooltip:
    'inline-flex shrink-0 items-center justify-center @max-[469px]:size-7 [&>.dcf-tooltip]:hidden @max-[469px]:[&>.dcf-tooltip]:block @max-[469px]:group-focus-visible/approval:[&>.dcf-tooltip]:opacity-100!',
  triggerIconDanger: 'text-[var(--dcf-harness-color-text-danger)]',
  triggerLabel: '@max-[469px]:hidden min-w-0 max-w-[24ch] truncate whitespace-nowrap',
  triggerChevron: '@max-[469px]:hidden! inline-flex',
  panel:
    'absolute bottom-full left-0 z-40 mb-1 flex w-80 flex-col gap-0.5 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  item: 'flex w-full cursor-pointer items-start gap-3 rounded-md bg-transparent px-2 py-2 text-left outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  itemActive:
    'flex w-full cursor-pointer items-start gap-3 rounded-md bg-[var(--dcf-harness-interactive-active)] px-2 py-2 text-left outline-hidden focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  itemIcon: 'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  itemIconDanger: 'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-color-text-danger)]',
  itemBody: 'flex min-w-0 flex-1 flex-col gap-0.5',
  itemTitle: 'text-xs text-[var(--dcf-harness-fg)]',
  itemTitleDanger: 'text-xs text-[var(--dcf-harness-color-text-danger)]',
  itemDescription: 'text-[length:calc(var(--dcf-font-size)*11/14)] leading-snug text-[var(--dcf-harness-fg-muted)]',
  itemDescriptionDanger: 'text-[length:calc(var(--dcf-font-size)*11/14)] leading-snug text-[var(--dcf-harness-color-text-danger)]',
  itemCheck: `mt-0.5 size-3.5 text-[var(--dcf-harness-fg)] ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/check.svg)]`,
  note: 'px-2 py-1 text-[length:calc(var(--dcf-font-size)*11/14)] leading-snug text-[var(--dcf-harness-fg-muted)]',
  glyphHand: `size-4 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/hand.svg)]`,
  glyphPencilLine: `size-4 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/pencil-line.svg)]`,
  glyphShieldCheck: `size-4 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/shield-check.svg)]`,
  glyphShieldAlert: `size-4 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/shield-alert.svg)]`,
  glyphCheck: `size-3.5 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/check.svg)]`,
  glyphChevron: `size-3.5 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/chevron-down.svg)]`,
} as const satisfies IHarnessWorkspaceApprovalSelectorTheme;
