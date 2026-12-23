/** Utility classes used by the voice microphone button wrapper. */
export interface IVoiceMicButtonTheme {
  /** Classes of the span that wraps the chat mic button. */
  readonly root: string;
  /** Classes merged into the `enabled` slot of the chat button while a recording is live. */
  readonly recording: string;
  /** Classes merged into the `enabled` slot of the chat button while the text is produced. */
  readonly transcribing: string;
}

/**
 * Theme slots of the voice microphone button wrapper. The seat is the chat mic button itself:
 * the live states colour or pulse it through its `theme.enabled` slot, and the label carries
 * the phase and the failure reason.
 */
export const voiceMicButtonTheme = {
  root: "contents",
  recording: "text-[var(--dcf-harness-color-danger)]",
  transcribing: "animate-pulse",
} as const satisfies IVoiceMicButtonTheme;
