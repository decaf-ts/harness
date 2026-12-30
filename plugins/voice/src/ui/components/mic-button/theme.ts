/** Utility classes used by the voice microphone button. */
export interface IVoiceMicButtonTheme {
  /** Classes of the span that wraps the control. */
  readonly root: string;
  /** Classes of the button while the text is produced. */
  readonly busy: string;
  /** Classes of the box of the four small bars. */
  readonly busyBars: string;
  /** Classes of one small bar; the height and the delay are added to each. */
  readonly busyBar: string;
  /** Classes of the button that puts a kept text in the draft. */
  readonly insert: string;
}

/** Theme slots of the voice microphone button; the busy drawing is the one of the DSH. */
export const voiceMicButtonTheme = {
  root: "contents",
  busy: "size-7! p-0! cursor-progress! rounded-full! bg-[var(--dcf-harness-color-brand-primary)]! text-white!",
  busyBars: "flex h-4 items-center gap-0.5",
  busyBar: "w-0.5 rounded-sm bg-current",
  insert: "h-7! px-2! text-xs",
} as const satisfies IVoiceMicButtonTheme;
