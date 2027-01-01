/**
 * @module harness-prompt-studio/ui/components/block/theme
 * @description Theme of a prompt block.
 */

/**
 * @description Class slots of a block
 * @interface IHarnessPromptStudioBlockTheme
 * @property {string} root - the block surface.
 * @property {string} faded - added while the block is muted.
 * @property {string} header - the header row.
 * @property {string} handle - the drag handle control.
 * @property {string} title - the block name.
 * @property {string} tokens - the token count.
 * @property {string} actions - highlight, collapse, copy and menu controls of the header.
 * @property {string} body - the editor and its variant bar.
 * @property {string} wrapLine - a prefix or suffix line of a data block.
 * @property {string} note - the placeholder of a data block (spec 3).
 * @property {string} modalBody - body of the rename and delete windows.
 * @property {string} item - one dataset item chip with its rating bar.
 * @property {string} ratingBar - the segmented rating bar under a dataset item chip.
 * @property {string} ratingSegment - one grade segment of the rating bar.
 */
export interface IHarnessPromptStudioBlockTheme {
  readonly root: string;
  readonly faded: string;
  readonly header: string;
  readonly handle: string;
  readonly title: string;
  readonly tokens: string;
  readonly actions: string;
  readonly body: string;
  readonly wrapLine: string;
  readonly note: string;
  readonly modalBody: string;
  readonly item: string;
  readonly ratingBar: string;
  readonly ratingSegment: string;
}

export const harnessPromptStudioBlockTheme = {
  root: "flex w-full min-w-0 flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-2 text-sm text-[var(--dcf-harness-fg)]",
  faded: "opacity-60",
  header: "flex min-w-0 flex-wrap items-center gap-1",
  handle:
    "inline-flex size-[calc(var(--dcf-control-height)*0.833)] cursor-grab items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  title: "min-w-0 truncate text-xs font-medium text-[var(--dcf-harness-fg)]",
  tokens: "ml-auto shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  actions: "flex shrink-0 items-center gap-0.5",
  body: "flex w-full min-w-0 flex-col gap-2",
  wrapLine: "m-0 whitespace-pre-wrap break-words text-xs text-[var(--dcf-harness-fg-muted)]",
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  modalBody: "flex w-full min-w-0 flex-col gap-3",
  item: "inline-flex min-w-0 flex-col gap-0.5",
  ratingBar:
    "flex h-1 w-full min-w-6 overflow-hidden rounded-full bg-[var(--dcf-harness-bg-2)]",
  ratingSegment: "block h-full",
} as const satisfies IHarnessPromptStudioBlockTheme;
