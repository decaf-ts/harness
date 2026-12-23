/**
 * @module agent/components/agent-composer-shell/theme
 * @description Visual slots of the composer shell.
 * @summary Tailwind utility map for the card that wraps `ngx-decaf-harness-chat-composer`.
 * The embedded composer is a child component; its flattened presentation lives in the
 * component stylesheet as an irreducible `::ng-deep` exception.
 */

/**
 * @description Theme contract of {@link DcfAgentComposerShellComponent}.
 * @interface IAgentComposerShellTheme
 */
export interface IAgentComposerShellTheme {
  /** Root column wrapping the notice, dock, card and footer. */
  readonly root: string;
  /** Translated or literal notice banner above the dock. */
  readonly notice: string;
  /** Optional dock row above the card. */
  readonly dock: string;
  /** Card holding the accessory, composer editor and tools row. */
  readonly card: string;
  /** Projected accessory slot row. */
  readonly accessory: string;
  /** Wrapper around the embedded `ngx-decaf-harness-chat-composer`. */
  readonly editor: string;
  /** Tools row holding the permissions trigger and projected tools. */
  readonly tools: string;
  /** Projected tools slot inside the tools row. */
  readonly toolsSlot: string;
  /** Permissions trigger in its default state. */
  readonly permissions: string;
  /** Permissions trigger while `permissionsActive` is true. */
  readonly permissionsActive: string;
  /** Optional footer row below the card. */
  readonly footer: string;
}

/**
 * @description Tailwind class map of {@link DcfAgentComposerShellComponent}.
 * @summary Every colour utility carries its `dark:` pair; interactive controls keep an
 * AA focus outline in both palettes.
 * @const agentComposerShellTheme
 * @type {IAgentComposerShellTheme}
 */
export const agentComposerShellTheme = {
  root: 'dcf-agent-composer-shell flex w-full flex-col items-center px-6 pb-1',
  notice:
    'mb-1.5 w-full max-w-[760px] rounded-md bg-[var(--dcf-harness-bg-2)] px-2 py-1 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg)]',
  dock: 'flex max-w-full items-center justify-center gap-3 pt-1 text-[var(--dcf-harness-fg-muted)]',
  card: 'relative flex w-full max-w-[760px] flex-col rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] pt-2 shadow-theme-sm',
  accessory: 'flex items-center gap-2 px-4 pt-2.5',
  editor: 'min-w-0',
  tools: 'flex items-center gap-2 px-4 pb-3 pt-1',
  toolsSlot: 'flex min-w-0 flex-1 items-center gap-2',
  permissions:
    'inline-flex flex-none cursor-pointer items-center gap-1 rounded-sm border border-[var(--dcf-harness-color-border)] bg-transparent px-2.5 py-1 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-1 forced-colors:border-[ButtonText] forced-colors:focus-visible:outline-[Highlight]',
  permissionsActive:
    'inline-flex flex-none cursor-pointer items-center gap-1 rounded-sm border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] px-2.5 py-1 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-1 forced-colors:border-[ButtonText] forced-colors:focus-visible:outline-[Highlight]',
  footer:
    'flex w-full max-w-[760px] items-center justify-center pt-1 text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IAgentComposerShellTheme;
