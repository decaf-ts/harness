/**
 * @module harness-core/ui/components/account/theme
 * @description Tailwind class slots of the account block of Settings > General.
 * @summary Fields and buttons are styled by the `@decaf-ts/for-angular` kit through their own
 * props; the map carries the layout and the muted and danger text lines.
 */

/**
 * @description Tailwind class slots rendered by the account block
 * @property {string} root - Column of the block, with the inset of a settings row (`px-6 py-4`).
 * @property {string} hint - Muted text naming what the block offers.
 * @property {string} status - Line with the signed-in user name.
 * @property {string} notice - Text of a limited device or an unreadable account.
 * @property {string} form - Column of the fields and the actions.
 * @property {string} field - One field: label, control and error.
 * @property {string} actions - Row of the buttons, right-aligned as the actions of the settings form; the kit capitalises every word, so `normal-case!` lives on the button slot.
 * @property {string} button - `normal-case!` for the buttons of the block.
 * @property {string} error - Failure of the form in the danger tone.
 * @interface IHarnessAccountTheme
 * @memberOf module:harness-core/ui/components/account/theme
 */
export interface IHarnessAccountTheme {
  readonly root: string;
  readonly hint: string;
  readonly status: string;
  readonly notice: string;
  readonly form: string;
  readonly field: string;
  readonly actions: string;
  readonly button: string;
  readonly error: string;
}

/**
 * @description Tailwind classes consumed by the account block template
 * @const harnessAccountTheme
 * @type {IHarnessAccountTheme}
 * @memberOf module:harness-core/ui/components/account/theme
 */
export const harnessAccountTheme = {
  root: "flex flex-col gap-3 px-6 py-4",
  hint: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  status: "m-0 text-sm font-medium",
  notice: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  form: "flex flex-col gap-3",
  field: "flex flex-col",
  actions: "flex flex-wrap items-center justify-end gap-2",
  button: "normal-case!",
  error: "m-0 text-sm text-[var(--dcf-harness-color-text-danger)]",
} as const satisfies IHarnessAccountTheme;
