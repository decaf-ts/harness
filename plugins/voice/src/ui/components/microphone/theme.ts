/** Utility classes of the microphone card: the list and the 8 level bars beside it (DSH `.inputLevel`). */
export const voiceMicrophoneTheme = {
  row: "flex w-full min-w-0 items-center gap-2",
  list: "min-w-0 flex-1",
  meter: "inline-flex shrink-0 items-center gap-[3px]",
  bar: "h-3 w-[3px] rounded-[1px] bg-[var(--dcf-harness-color-border)] data-[active=true]:bg-[var(--dcf-harness-color-success)]",
} as const;
