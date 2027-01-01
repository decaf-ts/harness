/**
 * @module harness-prompt-studio/ui/components/editor/theme
 * @description Theme of the Prompt Studio editor area.
 */

/**
 * @description Class slots of the editor area
 * @interface IHarnessPromptStudioEditorTheme
 * @property {string} root - the column.
 * @property {string} form - the Messages tab: the two messages, Save and the shortcuts.
 * @property {string} messages - the two message sections.
 * @property {string} actions - row of the save button.
 * @property {string} shortcuts - the shortcut line below the messages.
 * @property {string} note - a placeholder tab body.
 */
export interface IHarnessPromptStudioEditorTheme {
  readonly root: string;
  readonly form: string;
  readonly messages: string;
  readonly actions: string;
  readonly shortcuts: string;
  readonly note: string;
}

export const harnessPromptStudioEditorTheme = {
  root: "flex w-full min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  form: "flex w-full min-w-0 flex-col gap-3",
  messages: "flex w-full min-w-0 flex-col gap-3",
  actions: "flex items-center justify-end gap-2",
  shortcuts: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  note: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessPromptStudioEditorTheme;
