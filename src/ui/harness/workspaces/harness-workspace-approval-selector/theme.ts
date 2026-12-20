/**
 * @module harness-ui/workspaces/harness-workspace-approval-selector/theme
 * @description Tailwind class map of the composer approval-mode selector.
 */
export interface IHarnessWorkspaceApprovalSelectorTheme {
  readonly root: string;
  readonly trigger: string;
  readonly triggerGlyph: string;
  readonly triggerGlyphDanger: string;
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
  trigger:
    'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-lg bg-transparent px-2.5 text-[13px] leading-none text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/20 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  triggerGlyph: `size-3.5 text-[var(--dcf-harness-fg-muted)] ${GLYPH_BASE}`,
  triggerGlyphDanger: `size-3.5 text-[var(--dcf-harness-color-text-danger)] ${GLYPH_BASE}`,
  triggerLabel: 'min-w-0 max-w-[24ch] truncate whitespace-nowrap',
  triggerChevron: `size-3.5 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/chevron-down.svg)]`,
  panel:
    'absolute bottom-full left-0 z-40 mb-1 flex w-80 flex-col gap-0.5 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[13px] [box-shadow:var(--dcf-harness-shadow-popover)]',
  item: 'flex w-full cursor-pointer items-start gap-3 rounded-md bg-transparent px-2 py-2 text-left outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-logo)]',
  itemActive:
    'flex w-full cursor-pointer items-start gap-3 rounded-md bg-[var(--dcf-harness-interactive-active)] px-2 py-2 text-left outline-hidden focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-logo)]',
  itemIcon: 'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  itemIconDanger: 'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-color-text-danger)]',
  itemBody: 'flex min-w-0 flex-1 flex-col gap-0.5',
  itemTitle: 'text-xs text-[var(--dcf-harness-fg)]',
  itemTitleDanger: 'text-xs text-[var(--dcf-harness-color-text-danger)]',
  itemDescription: 'text-[11px] leading-snug text-[var(--dcf-harness-fg-muted)]',
  itemDescriptionDanger: 'text-[11px] leading-snug text-[var(--dcf-harness-color-text-danger)]',
  itemCheck: `mt-0.5 size-3.5 text-[var(--dcf-harness-fg)] ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/check.svg)]`,
  glyphHand: `size-4 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/hand.svg)]`,
  glyphPencilLine: `size-4 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/pencil-line.svg)]`,
  glyphShieldCheck: `size-4 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/shield-check.svg)]`,
  glyphShieldAlert: `size-4 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/shield-alert.svg)]`,
  glyphCheck: `size-3.5 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/check.svg)]`,
  glyphChevron: `size-3.5 ${GLYPH_BASE} [mask-image:url(/assets/harness/icons/chevron-down.svg)]`,
} as const satisfies IHarnessWorkspaceApprovalSelectorTheme;
