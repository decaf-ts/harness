/**
 * @module harness-core/ui/components/folder-field/theme
 * @description Tailwind class slots of the folder field.
 * @summary The input and the button are styled by the `@decaf-ts/for-angular` kit through their own props, so
 * this map carries only the layout and the muted helper line.
 */

/**
 * @description Tailwind class slots rendered by the folder field
 * @property {string} root - Column: label, input row, helper, error and folder browser.
 * @property {string} row - Input and "Choose" on one line at every width.
 * @property {string} input - Growing cell of the input.
 * @property {string} button - `normal-case!` for "Choose", which the kit capitalises on every word.
 * @property {string} helper - Muted helper line under the input.
 * @property {string} browser - Space above the open folder browser.
 * @interface IFolderFieldTheme
 * @memberOf module:harness-core/ui/components/folder-field/theme
 */
export interface IFolderFieldTheme {
  readonly root: string;
  readonly row: string;
  readonly input: string;
  readonly button: string;
  readonly helper: string;
  readonly browser: string;
}

/**
 * @description Tailwind classes consumed by the folder field template
 * @const folderFieldTheme
 * @type {IFolderFieldTheme}
 * @memberOf module:harness-core/ui/components/folder-field/theme
 */
export const folderFieldTheme = {
  root: "flex min-w-0 flex-col",
  row: "flex min-w-0 items-start gap-2",
  input: "min-w-0 flex-1",
  button: "normal-case!",
  helper: "m-0 mt-1 text-xs text-[var(--dcf-harness-fg-muted)]",
  browser: "mt-3",
} as const satisfies IFolderFieldTheme;
