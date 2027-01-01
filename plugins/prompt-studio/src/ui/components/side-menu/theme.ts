/**
 * @module harness-prompt-studio/ui/components/side-menu/theme
 * @description Theme of the Prompt Studio side menu.
 */

/**
 * @description Class slots of the side menu
 * @interface IHarnessPromptStudioSideMenuTheme
 * @property {string} root - the column.
 * @property {string} header - row that holds New Prompt.
 * @property {string} project - the project select.
 * @property {string} search - the search field.
 * @property {string} section - one list block.
 * @property {string} sectionTitle - title of a list block.
 * @property {string} sectionAction - icon-only action beside a section title.
 * @property {string} note - muted line for an empty list or a wait.
 * @property {string} alert - error line.
 * @property {string} modalBody - body of the rename and delete windows.
 */
export interface IHarnessPromptStudioSideMenuTheme {
  readonly root: string;
  readonly header: string;
  readonly project: string;
  readonly search: string;
  readonly section: string;
  readonly sectionTitle: string;
  readonly sectionAction: string;
  readonly note: string;
  readonly alert: string;
  readonly modalBody: string;
}

export const harnessPromptStudioSideMenuTheme = {
  root: "flex w-full min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex w-full items-center justify-between gap-2",
  project: "w-full",
  search: "w-full",
  section: "flex min-w-0 flex-col gap-1",
  sectionTitle: "m-0 px-2 text-xs font-medium tracking-normal text-[var(--dcf-harness-fg-muted)]",
  sectionAction:
    "inline-flex size-[calc(var(--dcf-control-height)*0.75)] items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  note: "m-0 px-2 text-xs text-[var(--dcf-harness-fg-muted)]",
  alert: "m-0 rounded-md border border-error-500/40 bg-error-500/10 px-2 py-1 text-xs text-error-600 dark:text-error-400",
  modalBody: "flex flex-col gap-3 px-1 py-1",
} as const satisfies IHarnessPromptStudioSideMenuTheme;
