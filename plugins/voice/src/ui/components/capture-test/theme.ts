/**
 * @module harness-voice/ui/components/capture-test/theme
 * @description Classes of the test row: the settings row and what it shows under it, in the full width.
 */
export const voiceCaptureTestTheme = {
  root: "block w-full border-b border-[var(--dcf-harness-color-border)]",
  // The row without its own line: the line is under what the test shows.
  item: "grid w-full grid-cols-1 items-center gap-x-4 gap-y-2 px-6 py-4 sm:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]",
  detail: "flex flex-col gap-3 px-6 pb-4",
} as const;
