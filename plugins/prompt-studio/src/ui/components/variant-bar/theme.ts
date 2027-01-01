/**
 * @module harness-prompt-studio/ui/components/variant-bar/theme
 * @description Theme of the variant bar of a block.
 */

/**
 * @description Class slots of the variant bar
 * @interface IHarnessPromptStudioVariantBarTheme
 * @property {string} root - the bar row.
 * @property {string} chips - the variant chips and the add control.
 * @property {string} chipWrap - one chip with its menu trigger.
 * @property {string} chip - base classes of a variant chip.
 * @property {string} chipActive - classes added to the active chip.
 * @property {string} version - the version number shown on a chip.
 * @property {string} menuTrigger - the per-chip menu trigger.
 * @property {string} add - the "+" control that adds a variant.
 * @property {string} modalBody - body of the rename window.
 * @property {string} variant - one variant with its chip and rating bar.
 * @property {string} ratingBar - the segmented rating bar under a chip.
 * @property {string} ratingSegment - one grade segment of the rating bar.
 */
export interface IHarnessPromptStudioVariantBarTheme {
  readonly root: string;
  readonly chips: string;
  readonly chipWrap: string;
  readonly chip: string;
  readonly chipActive: string;
  readonly version: string;
  readonly menuTrigger: string;
  readonly add: string;
  readonly modalBody: string;
  readonly variant: string;
  readonly ratingBar: string;
  readonly ratingSegment: string;
}

export const harnessPromptStudioVariantBarTheme = {
  root: "flex w-full min-w-0 items-center justify-between gap-2",
  chips: "flex min-w-0 flex-wrap items-center gap-1",
  chipWrap:
    "inline-flex min-w-0 items-center rounded-full border border-[var(--dcf-harness-color-border)]",
  chip: "inline-flex min-w-0 items-center gap-1 rounded-full px-2 py-1 text-xs text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  chipActive:
    "bg-[var(--dcf-harness-accent-weak)] font-medium text-[var(--dcf-harness-fg)]",
  version: "text-[var(--dcf-harness-fg-muted)]",
  menuTrigger:
    "inline-flex size-[calc(var(--dcf-control-height)*0.75)] items-center justify-center rounded-full text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  add: "inline-flex size-[calc(var(--dcf-control-height)*0.75)] items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  modalBody: "flex w-full min-w-0 flex-col gap-3",
  variant: "inline-flex min-w-0 flex-col gap-0.5",
  ratingBar:
    "flex h-1 w-full min-w-6 overflow-hidden rounded-full bg-[var(--dcf-harness-bg-2)]",
  ratingSegment: "block h-full",
} as const satisfies IHarnessPromptStudioVariantBarTheme;
