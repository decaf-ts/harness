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
  // The switch of `plugins/hooks`, whose state follows the server and never the click.
  switch:
    "group inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-gray-400 bg-gray-300 p-0.5 aria-checked:border-primary-500 aria-checked:bg-primary-500 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:border-gray-500 dark:bg-gray-600 dark:aria-checked:border-primary-400 dark:aria-checked:bg-primary-500",
  knob: "size-4.5 rounded-full bg-white transition-transform group-aria-checked:translate-x-5 motion-reduce:transition-none dark:group-aria-checked:bg-gray-900",
} as const;
