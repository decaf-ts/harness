/**
 * @module harness-voice/ui/components/theme
 * @description Classes the cards of the voice section share.
 */
export const voiceSectionTheme = {
  cards: "flex w-full flex-col gap-6",
  list: "m-0 flex list-none flex-col p-0",
  block: "flex flex-col gap-3 px-6 py-4",
  actions: "flex flex-wrap items-center justify-end gap-2 px-6 py-3",
  side: "flex min-w-0 flex-wrap items-center justify-end gap-2",
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  /** What the plugin does, under the switch row of the card drawn while it is off (`main.theme.offText`, with the bottom inset the row above gave it). */
  about: "m-0 px-6 pt-4 pb-4 text-[var(--dcf-harness-fg)]",
  cardNote: "m-0 px-6 py-4 text-xs text-[var(--dcf-harness-fg-muted)]",
  text: "m-0 text-sm text-[var(--dcf-harness-fg)]",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
  code: "block w-full overflow-x-auto rounded-md border border-[var(--dcf-harness-color-border)] p-2 font-mono text-xs whitespace-pre-wrap break-all",
  progress: "block w-full",
  area: "w-full rounded-md border border-[var(--dcf-harness-color-border)] bg-transparent p-2 text-sm text-[var(--dcf-harness-fg)]",
} as const;
