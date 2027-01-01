/**
 * @module harness-prompt-studio/ui/components/editor/theme
 * @description Theme of the Prompt Studio editor area.
 */

/**
 * @description Class slots of the editor area
 * @interface IHarnessPromptStudioEditorTheme
 * @property {string} root - the column.
 * @property {string} form - the prompt tab: the two message fields and the save button.
 * @property {string} actions - row of the save button.
 */
export interface IHarnessPromptStudioEditorTheme {
  readonly root: string;
  readonly form: string;
  readonly actions: string;
}

export const harnessPromptStudioEditorTheme = {
  root: "flex w-full min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  form: "flex w-full min-w-0 flex-col gap-3",
  actions: "flex items-center justify-end gap-2",
} as const satisfies IHarnessPromptStudioEditorTheme;
