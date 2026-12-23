/**
 * @module harness-providers/ui/components/pane/theme
 * @description Theme of the header and save notice of a provider.
 */

/**
 * @description Class slots of the provider pane
 * @interface IHarnessProvidersPaneTheme
 * @property {string} root - the block.
 * @property {string} header - name and actions.
 * @property {string} name - the name, as title or input.
 * @property {string} menuAnchor - holds the menu.
 * @property {string} menu - the menu panel.
 * @property {string} item - a menu item.
 * @property {string} danger - added to the destructive one.
 * @property {string} divider - between the items.
 * @property {string} muted - a neutral text.
 * @property {string} success - a text of what worked.
 * @property {string} error - a text of what failed.
 * @property {string} facts - what is known of an installed program.
 * @property {string} commandRow - the command and its copy button.
 * @property {string} code - the command itself.
 * @property {string} rows - the block of an installed program, made of settings rows.
 * @property {string} inset - added to the notices of an installed program, which are not in a row.
 */
export interface IHarnessProvidersPaneTheme {
  readonly root: string;
  readonly header: string;
  readonly name: string;
  readonly menuAnchor: string;
  readonly menu: string;
  readonly item: string;
  readonly danger: string;
  readonly divider: string;
  readonly muted: string;
  readonly success: string;
  readonly error: string;
  readonly facts: string;
  readonly commandRow: string;
  readonly code: string;
  readonly rows: string;
  readonly inset: string;
}

export const harnessProvidersPaneTheme = {
  root: "flex min-w-0 flex-col gap-2 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex flex-wrap items-center gap-2",
  name: "m-0 min-w-0 flex-1 truncate text-base font-semibold",
  menuAnchor: "relative",
  menu: "absolute top-full right-0 z-40 mt-1 flex w-44 flex-col gap-0.5 rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 [box-shadow:var(--dcf-harness-shadow-popover)]",
  item: "flex w-full cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  danger: "text-[var(--dcf-harness-color-text-danger)]!",
  divider: "my-1 h-px bg-[var(--dcf-harness-color-border)]",
  muted: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  success: "m-0 text-xs text-[var(--dcf-harness-color-text-success)]",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  facts: "m-0 flex list-none flex-col gap-0.5 p-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  commandRow: "flex min-w-0 flex-wrap items-center gap-2",
  code: "min-w-0 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-2 py-1 font-mono text-[length:calc(var(--dcf-font-size)*13/14)] break-all select-all",
  rows: "flex min-w-0 flex-col text-sm text-[var(--dcf-harness-fg)]",
  inset: "px-6 has-[p,ngx-decaf-alert]:py-3",
} as const satisfies IHarnessProvidersPaneTheme;
