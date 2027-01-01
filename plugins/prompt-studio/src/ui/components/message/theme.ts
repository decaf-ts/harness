/**
 * @module harness-prompt-studio/ui/components/message/theme
 * @description Theme of one message section (System Message or User Message).
 */

/**
 * @description Class slots of a message section
 * @interface IHarnessPromptStudioMessageTheme
 * @property {string} root - the section surface.
 * @property {string} header - the header row with the title, token count and controls.
 * @property {string} title - the message title.
 * @property {string} tokens - the token count of the composed message.
 * @property {string} actions - collapse and copy controls.
 * @property {string} control - the icon control of the header.
 * @property {string} body - the blocks and the add-block control.
 * @property {string} insert - the insert control between two blocks.
 * @property {string} add - the Add Block row at the end.
 */
export interface IHarnessPromptStudioMessageTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly tokens: string;
  readonly actions: string;
  readonly control: string;
  readonly body: string;
  readonly insert: string;
  readonly add: string;
}

export const harnessPromptStudioMessageTheme = {
  root: "flex w-full min-w-0 flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] p-2",
  header: "flex min-w-0 flex-wrap items-center gap-2",
  title: "m-0 min-w-0 truncate text-sm font-medium text-[var(--dcf-harness-fg)]",
  tokens: "ml-auto shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  actions: "flex shrink-0 items-center gap-0.5",
  control:
    "inline-flex size-[calc(var(--dcf-control-height)*0.833)] items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  body: "flex w-full min-w-0 flex-col gap-1",
  insert: "flex w-full min-w-0 items-center justify-center py-0.5",
  add: "flex w-full min-w-0 items-center justify-start pt-1",
} as const satisfies IHarnessPromptStudioMessageTheme;
