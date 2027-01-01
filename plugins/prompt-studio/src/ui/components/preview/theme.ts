/**
 * @module harness-prompt-studio/ui/components/preview/theme
 * @description Theme of the Preview dialog of Prompt Studio.
 */

/**
 * @description Class slots of the Preview dialog
 * @interface IHarnessPromptStudioPreviewTheme
 * @property {string} root - the dialog body column.
 * @property {string} section - one message section.
 * @property {string} header - the message heading row.
 * @property {string} heading - the message title.
 * @property {string} copy - the copy button of a section.
 * @property {string} block - the code block wrapper.
 */
export interface IHarnessPromptStudioPreviewTheme {
  readonly root: string;
  readonly section: string;
  readonly header: string;
  readonly heading: string;
  readonly copy: string;
  readonly block: string;
}

export const harnessPromptStudioPreviewTheme = {
  root: "flex w-full min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  section: "flex w-full min-w-0 flex-col gap-1",
  header: "flex min-w-0 items-center justify-between gap-2",
  heading: "m-0 text-sm font-medium text-[var(--dcf-harness-fg)]",
  copy: "shrink-0",
  block: "min-w-0",
} as const satisfies IHarnessPromptStudioPreviewTheme;
