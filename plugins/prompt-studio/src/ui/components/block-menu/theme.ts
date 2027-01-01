/**
 * @module harness-prompt-studio/ui/components/block-menu/theme
 * @description Theme of the block menu.
 */

/**
 * @description Class slots of the block menu
 * @interface IHarnessPromptStudioBlockMenuTheme
 * @property {string} root - the trigger wrap.
 * @property {string} trigger - the add-block text trigger.
 * @property {string} iconTrigger - the icon-only trigger of a block menu or an insert gap.
 */
export interface IHarnessPromptStudioBlockMenuTheme {
  readonly root: string;
  readonly trigger: string;
  readonly iconTrigger: string;
}

export const harnessPromptStudioBlockMenuTheme = {
  root: "inline-flex min-w-0 items-center",
  trigger: "",
  iconTrigger:
    "inline-flex size-[calc(var(--dcf-control-height)*0.972)] items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
} as const satisfies IHarnessPromptStudioBlockMenuTheme;
