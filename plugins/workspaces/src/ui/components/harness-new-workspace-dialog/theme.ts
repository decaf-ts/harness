/**
 * @module harness-workspaces/ui/components/harness-new-workspace-dialog/theme
 * @description Tailwind class slots of the harness new-workspace dialog.
 * @summary Holds the constants and interfaces that belong only to
 * {@link DcfHarnessNewWorkspaceDialogComponent}. The modal frame owns the overlay, surface, title,
 * description and footer; controls (inputs, select, buttons) are styled by the `@decaf-ts/for-angular`
 * kit through their own props (`color`, `fill`, `size`), so this map carries only the form column,
 * the field column, the suggestion line and the error line, with colours from the harness tokens
 * (`var(--dcf-harness-*)`, flipped under `.dcf-palette-dark`). No slot restyles a kit control.
 */

/**
 * @description Tailwind class slots rendered by the new-workspace dialog.
 * @property {string} body - Form column inside the modal body.
 * @property {string} field - Labelled field column.
 * @property {string} hint - Suggestion line under the project select.
 * @property {string} error - Error line (create failure).
 * @interface IHarnessNewWorkspaceDialogTheme
 * @memberOf module:harness-workspaces/ui/components/harness-new-workspace-dialog/theme
 */
export interface IHarnessNewWorkspaceDialogTheme {
  readonly body: string;
  readonly field: string;
  readonly hint: string;
  readonly error: string;
}

/**
 * @description Tailwind classes consumed by the new-workspace dialog template.
 * @const harnessNewWorkspaceDialogTheme
 * @type {IHarnessNewWorkspaceDialogTheme}
 * @memberOf module:harness-workspaces/ui/components/harness-new-workspace-dialog/theme
 */
export const harnessNewWorkspaceDialogTheme = {
  body: "flex flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  field: "flex flex-col gap-1",
  hint: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-sm text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessNewWorkspaceDialogTheme;
