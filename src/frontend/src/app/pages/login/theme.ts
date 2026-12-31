/**
 * @module app/pages/login/theme
 * @description Tailwind class slots of the login screen.
 */

/**
 * @description Class slots of the login screen
 * @interface IHarnessLoginTheme
 * @property {string} page - Centring frame of the screen.
 * @property {string} column - Column holding the title, the form or notice and the token button.
 * @property {string} title - Page heading.
 * @property {string} subtitle - One line under the heading.
 * @property {string} notice - Panel with the account-missing or unreadable text.
 * @property {string} noticeText - Text inside a notice panel.
 * @property {string} code - Inline command inside a notice.
 * @property {string} error - Error line over a form or inside the token modal.
 * @property {string} tokenButton - Secondary button under the form.
 * @property {string} modalBody - Body of the token modal.
 * @memberOf module:app/pages/login/theme
 */
export interface IHarnessLoginTheme {
  readonly page: string;
  readonly column: string;
  readonly title: string;
  readonly subtitle: string;
  readonly notice: string;
  readonly noticeText: string;
  readonly code: string;
  readonly error: string;
  readonly tokenButton: string;
  readonly modalBody: string;
}

/**
 * @description Theme of the login screen
 * @const harnessLoginTheme
 * @type {IHarnessLoginTheme}
 * @memberOf module:app/pages/login/theme
 */
export const harnessLoginTheme = {
  page: "flex min-h-screen w-full items-center justify-center bg-[var(--dcf-harness-bg)] px-4 py-10 text-[var(--dcf-harness-fg)]",
  column: "flex w-full max-w-sm flex-col gap-4",
  title: "m-0 text-2xl font-semibold text-[var(--dcf-harness-fg)]",
  subtitle: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  notice:
    "flex flex-col gap-2 rounded-lg border border-[var(--dcf-harness-alias-border-default)] bg-[var(--dcf-harness-card-background)] p-4 text-sm",
  noticeText: "m-0 text-[var(--dcf-harness-fg)]",
  code: "rounded bg-[var(--dcf-harness-bg-2)] px-1.5 py-0.5 font-mono text-[var(--dcf-harness-fg)]",
  error: "m-0 rounded-lg border border-[var(--dcf-harness-color-danger)]/30 bg-[var(--dcf-harness-color-danger)]/10 px-3 py-2 text-sm text-[var(--dcf-harness-color-text-danger)]",
  tokenButton: "w-full",
  modalBody: "flex flex-col gap-3",
} as const satisfies IHarnessLoginTheme;
