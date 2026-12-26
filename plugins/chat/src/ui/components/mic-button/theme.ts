/** Utility classes used by the composer microphone button. */
export interface IChatMicButtonTheme {
  readonly root: string;
  readonly button: string;
  readonly disabled: string;
  readonly enabled: string;
}

export const chatMicButtonTheme = {
  root: 'dcf-chat-mic-button relative inline-flex shrink-0',
  button: 'size-7! p-0!',
  disabled: 'cursor-not-allowed! opacity-50',
  enabled: '',
} as const satisfies IChatMicButtonTheme;
